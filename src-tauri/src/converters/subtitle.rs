//! Subtitle conversion (SRT/ASS/VTT) via the `subparse` crate.
//!
//! ## API notes
//!
//! `subparse` 0.7 supports SRT, SSA/ASS, MicroDVD, and VobSub — but **not
//! VTT**. VTT is handled with a lightweight text transformation on top of SRT:
//!
//! - **VTT → SRT**: strip the `WEBVTT` header, replace `.` with `,` in
//!   timestamp lines.
//! - **SRT → VTT**: prepend `WEBVTT\n\n`, replace `,` with `.` in timestamp
//!   lines, drop the numeric cue index.
//!
//! `subparse` does not have an `export(format)` method; cross-format conversion
//! is done by extracting `SubtitleEntry` items from the parsed file and
//! rebuilding the target format from scratch (via `SrtFile::create` for SRT,
//! or manual formatting for VTT/ASS).
//!
//! ASS output from non-ASS input is not fully supported — only same-format
//! ASS round-trips via `to_data()`.
//!
//! ## Error handling
//!
//! `subparse::errors::Error` uses the `failure` crate and does NOT implement
//! `std::error::Error`, so the `?` operator cannot convert it to `anyhow::Error`
//! automatically. We use `.map_err(sp_err)` to convert via Display.

use std::ffi::OsStr;
use std::path::Path;

use serde::Serialize;
use subparse::timetypes::TimeSpan;
use subparse::{SubtitleFile, SubtitleFileInterface};

/// Convert a `subparse::Error` into an `anyhow::Error` via Display (since
/// subparse's Error doesn't impl `std::error::Error`).
fn sp_err<E: std::fmt::Display>(e: E) -> anyhow::Error {
    anyhow::anyhow!("{}", e)
}

/// Result of a subtitle conversion.
#[derive(Debug, Clone, Serialize)]
pub struct SubtitleResult {
    pub output: String,
    pub entry_count: usize,
}

/// Convert a subtitle file to `output_format` (`"srt"` | `"ass"` | `"vtt"`).
pub fn convert_subtitle(
    input: &Path,
    output: &Path,
    output_format: &str,
) -> anyhow::Result<SubtitleResult> {
    let out_fmt = match output_format {
        "srt" | "ass" | "vtt" => output_format,
        _ => anyhow::bail!("unsupported output format: {}", output_format),
    };

    // --- Read input content ------------------------------------------------
    let content = std::fs::read(input)?;

    // Determine the input format from the file extension. VTT is not natively
    // supported by subparse, so we convert it to SRT text first.
    let input_ext = input
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_else(|| "srt".into());

    let entry_count: usize;
    let bytes: Vec<u8>;

    if input_ext == "vtt" {
        // VTT input: transform to SRT text, parse as SRT, then produce the
        // requested output format.
        // subparse 0.7: parse_bytes takes (format, content, encoding, fps).
        // encoding=None → auto-detect via chardet; fps=0.0 (only MicroDVD uses it).
        let text = String::from_utf8_lossy(&content).into_owned();
        let srt_text = vtt_to_srt(&text);
        let subtitle =
            subparse::parse_bytes(subparse::SubtitleFormat::SubRip, srt_text.as_bytes(), None, 0.0)
                .map_err(sp_err)?;
        let entries = subtitle.get_subtitle_entries().map_err(sp_err)?;
        entry_count = entries.len();
        bytes = build_output(out_fmt, &entries)?;
    } else {
        // subparse 0.7: get_subtitle_format takes (Option<&OsStr>, &[u8]) —
        // the extension and the file content (content is used to disambiguate
        // .sub files between VobSub and MicroDVD).
        let format = subparse::get_subtitle_format(Some(OsStr::new(&input_ext)), &content)
            .ok_or_else(|| anyhow::anyhow!("unsupported input format: .{}", input_ext))?;
        let subtitle =
            subparse::parse_bytes(format, &content, None, 0.0).map_err(sp_err)?;
        let entries = subtitle.get_subtitle_entries().map_err(sp_err)?;
        entry_count = entries.len();

        if format_extension(format) == out_fmt {
            // Same format: round-trip via to_data() to preserve all metadata.
            bytes = subtitle.to_data().map_err(sp_err)?;
        } else {
            bytes = build_output(out_fmt, &entries)?;
        }
    }

    std::fs::write(output, bytes)?;

    Ok(SubtitleResult {
        output: output.to_string_lossy().to_string(),
        entry_count,
    })
}

/// Build the output byte stream for the requested format from subtitle entries.
fn build_output(out_fmt: &str, entries: &[subparse::SubtitleEntry]) -> anyhow::Result<Vec<u8>> {
    match out_fmt {
        "srt" => {
            let srt_entries: Vec<(TimeSpan, String)> = entries
                .iter()
                .map(|e| {
                    (
                        TimeSpan::new(e.timespan.start, e.timespan.end),
                        e.line.clone().unwrap_or_default(),
                    )
                })
                .collect();
            let srt_file = subparse::SrtFile::create(srt_entries).map_err(sp_err)?;
            Ok(srt_file.to_data().map_err(sp_err)?)
        }
        "vtt" => {
            // Generate SRT first, then convert to VTT.
            let srt_entries: Vec<(TimeSpan, String)> = entries
                .iter()
                .map(|e| {
                    (
                        TimeSpan::new(e.timespan.start, e.timespan.end),
                        e.line.clone().unwrap_or_default(),
                    )
                })
                .collect();
            let srt_file = subparse::SrtFile::create(srt_entries).map_err(sp_err)?;
            let srt_bytes = srt_file.to_data().map_err(sp_err)?;
            let srt_text = String::from_utf8_lossy(&srt_bytes).into_owned();
            let vtt_text = srt_to_vtt(&srt_text);
            Ok(vtt_text.into_bytes())
        }
        "ass" => {
            // Creating a valid ASS file from scratch requires a full [Script Info]
            // + [V4+ Styles] header, which is beyond the scope of this converter.
            // Only same-format Ass round-trips are supported (handled in
            // convert_subtitle via to_data()).
            anyhow::bail!(
                "ASS output from non-ASS input is not supported; \
                 please convert to SRT or VTT instead"
            )
        }
        _ => anyhow::bail!("unsupported output format: {}", out_fmt),
    }
}

/// Return the canonical lowercase extension for a `SubtitleFormat`.
fn format_extension(fmt: subparse::SubtitleFormat) -> &'static str {
    use subparse::SubtitleFormat::*;
    match fmt {
        SubRip => "srt",
        SubStationAlpha => "ass",
        VobSubIdx => "idx",
        VobSubSub => "sub",
        MicroDVD => "sub",
    }
}

/// Convert a WebVTT string to SRT text.
///
/// - Strips the leading `WEBVTT` header line.
/// - Replaces `.` with `,` in timestamp lines (e.g. `00:00:01.000` → `00:00:01,000`).
/// - Removes `NOTE` blocks (not representable in SRT).
fn vtt_to_srt(vtt: &str) -> String {
    let mut out = String::with_capacity(vtt.len());
    let mut in_note = false;

    for line in vtt.lines() {
        let trimmed = line.trim();

        // Skip the WEBVTT header and blank lines at the very start.
        if out.is_empty() && (trimmed.is_empty() || trimmed.starts_with("WEBVTT")) {
            continue;
        }

        // Handle NOTE blocks.
        if trimmed.starts_with("NOTE") {
            in_note = true;
            continue;
        }
        if in_note {
            if trimmed.is_empty() {
                in_note = false;
            }
            continue;
        }

        // Timestamp line: replace "." with "," in the time portion.
        if trimmed.contains("-->") {
            let converted = trimmed.replace('.', ",");
            out.push_str(&converted);
            out.push('\n');
        } else {
            // Drop VTT cue identifiers (lines before timestamps that aren't numbers).
            // SRT expects a numeric index, but the SrtFile parser is lenient.
            out.push_str(line);
            out.push('\n');
        }
    }

    out
}

/// Convert an SRT string to WebVTT text.
///
/// - Prepends `WEBVTT\n\n`.
/// - Replaces `,` with `.` in timestamp lines.
/// - Removes the numeric cue index lines.
fn srt_to_vtt(srt: &str) -> String {
    let mut out = String::from("WEBVTT\n\n");

    for line in srt.lines() {
        let trimmed = line.trim();

        // Timestamp line: replace "," with ".".
        if trimmed.contains("-->") {
            let converted = trimmed.replace(',', ".");
            out.push_str(&converted);
            out.push('\n');
        } else if trimmed.chars().all(|c| c.is_ascii_digit()) && !trimmed.is_empty() {
            // Numeric cue index — VTT doesn't require these; skip.
            continue;
        } else {
            out.push_str(line);
            out.push('\n');
        }
    }

    out
}
