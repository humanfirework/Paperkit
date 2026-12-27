//! MPKG (NetEase Cloud Music video package) extraction.
//!
//! MPKG files come in two flavors:
//!
//! 1. A ZIP archive wrapping a single MP4 file.
//! 2. A raw binary stream with an MP4 stream embedded somewhere inside.
//!
//! This module attempts ZIP unwrapping first, then falls back to a
//! byte-by-byte scan for the MP4 `ftyp` box, validated against a major-brand
//! whitelist.
//!
//! Implements Task 0.4 of the Rust core converter migration.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use anyhow::{anyhow, Context, Result};
use serde::Serialize;

/// Major-brand whitelist — the 4 ASCII bytes that follow the `ftyp` marker
/// in a valid MP4 box header. Used to reject false-positive `ftyp` matches
/// found while scanning raw bytes.
///
/// Source: ISO/IEC 14496-12 + common Apple/MPEG/HEIF/DASH brands seen in
/// NetEase MPKG-wrapped videos. (`heix` appears twice in the spec list but
/// is deduped here.)
static MAJOR_BRANDS: &[&[u8]] = &[
    b"isom", b"mp42", b"M4V ", b"M4A ", b"M4P ", b"M4B ", b"qt  ", b"MSNV",
    b"f4v ", b"iso2", b"avc1", b"iso3", b"iso4", b"iso5", b"iso6", b"iso7",
    b"iso8", b"iso9", b"mp41", b"dash", b"heic", b"heix", b"mif1", b"heim",
    b"heis", b"hevm", b"hevs",
];

/// Result of a single MPKG extraction.
#[derive(Debug, Clone, Serialize)]
pub struct MpkgResult {
    /// Absolute path of the source `.mpkg` file.
    pub input: String,
    /// Absolute path of the extracted `.mp4` file.
    pub output: String,
    /// Size of the extracted file in bytes.
    pub size: u64,
    /// How extraction was performed: `"zip"` or `"binary-scan"`.
    pub method: String,
}

/// Returns `true` if `bytes[offset..]` begins with an MP4 `ftyp` box whose
/// major brand is on the whitelist.
///
/// Layout of the first 12 bytes of an MP4 `ftyp` box:
/// ```text
/// [4 bytes box size, big-endian u32] [b"ftyp"] [4 bytes major brand]
/// ```
/// The size field is intentionally ignored — only the `ftyp` tag and a
/// whitelisted major brand are required for a match.
fn looks_like_ftyp_at(bytes: &[u8], offset: usize) -> bool {
    if offset + 12 > bytes.len() {
        return false;
    }
    if &bytes[offset + 4..offset + 8] != b"ftyp" {
        return false;
    }
    let brand = &bytes[offset + 8..offset + 12];
    MAJOR_BRANDS.iter().any(|valid| brand == *valid)
}

/// Scan every byte offset of `bytes` for the first valid `ftyp` box.
///
/// The MP4 stream is assumed to extend from the matched offset to EOF —
/// this is the simplest correct heuristic for NetEase MPKG payloads, which
/// append the raw MP4 after a variable-length header.
fn find_ftyp_offset(bytes: &[u8]) -> Option<usize> {
    if bytes.len() < 12 {
        return None;
    }
    // `looks_like_ftyp_at` needs 12 bytes, so the last legal start is
    // `len - 12`.
    let last = bytes.len() - 12;
    (0..=last).find(|&i| looks_like_ftyp_at(bytes, i))
}

/// Try to extract an MP4 from a ZIP-wrapped MPKG.
///
/// Looks first for an entry whose name ends in `.mp4` (case-insensitive);
/// if none, scans each entry's leading bytes for the `ftyp` magic. Returns
/// the extracted output path on success.
fn extract_from_zip(input: &Path, output_dir: &Path) -> Result<PathBuf> {
    let file = File::open(input)
        .with_context(|| format!("failed to open mpkg for zip read: {}", input.display()))?;
    let mut archive = zip::ZipArchive::new(file)
        .context("mpkg is not a readable zip archive")?;

    // Pass 1: find an entry whose name ends in ".mp4".
    let mut chosen: Option<usize> = None;
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            if entry.is_dir() {
                continue;
            }
            let name = entry.name();
            if name.len() >= 4
                && name[name.len() - 4..].eq_ignore_ascii_case(".mp4")
            {
                chosen = Some(i);
                break;
            }
        }
    }

    // Pass 2: no ".mp4" entry — probe each entry for the ftyp magic.
    if chosen.is_none() {
        for i in 0..archive.len() {
            // `by_index` borrows archive mutably; read the header then drop
            // the borrow before the next iteration.
            if let Ok(mut entry) = archive.by_index(i) {
                if entry.is_dir() {
                    continue;
                }
                let mut head = [0u8; 12];
                if entry.read_exact(&mut head).is_ok() && looks_like_ftyp_at(&head, 0) {
                    chosen = Some(i);
                    break;
                }
            }
        }
    }

    let idx = chosen.ok_or_else(|| {
        anyhow!("no mp4 entry found inside zip-wrapped mpkg")
    })?;

    // Re-open the chosen entry and stream its full contents to disk. The
    // entry must be re-fetched because the previous borrow (during probing)
    // has been released, but ZipFile is not seekable so we can't reuse it.
    let stem = input
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("extracted")
        .to_owned();
    let out_path = output_dir.join(format!("{stem}.mp4"));

    let mut entry = archive.by_index(idx).context("failed to re-open zip entry")?;
    let mut buf = Vec::with_capacity(entry.size() as usize);
    entry
        .read_to_end(&mut buf)
        .context("failed to read mp4 from zip entry")?;

    let mut out = File::create(&out_path)
        .with_context(|| format!("failed to create output file: {}", out_path.display()))?;
    out.write_all(&buf)
        .context("failed to write extracted mp4")?;

    Ok(out_path)
}

/// Fallback: scan raw bytes for the MP4 `ftyp` box and slice to EOF.
fn extract_from_binary(input: &Path, output_dir: &Path) -> Result<PathBuf> {
    let bytes = fs::read(input)
        .with_context(|| format!("failed to read mpkg bytes: {}", input.display()))?;

    let offset = find_ftyp_offset(&bytes).ok_or_else(|| {
        anyhow!("no ftyp box with a whitelisted major brand found in mpkg")
    })?;

    let stem = input
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("extracted")
        .to_owned();
    let out_path = output_dir.join(format!("{stem}.mp4"));

    let mut out = File::create(&out_path)
        .with_context(|| format!("failed to create output file: {}", out_path.display()))?;
    out.write_all(&bytes[offset..])
        .context("failed to write extracted mp4 stream")?;

    Ok(out_path)
}

/// Extract the MP4 stream from a single MPKG file.
///
/// Tries ZIP unwrapping first; if the file is not a valid ZIP (or contains
/// no MP4 entry), falls back to a raw byte scan for the `ftyp` box.
pub fn extract_mpkg(input: &Path, output_dir: &Path) -> Result<MpkgResult> {
    fs::create_dir_all(output_dir)
        .with_context(|| format!("failed to create output dir: {}", output_dir.display()))?;

    // Try ZIP first. A non-ZIP file fails fast at `ZipArchive::new`, so this
    // is cheap when the file is actually a raw binary MPKG.
    let (out_path, method) = match extract_from_zip(input, output_dir) {
        Ok(p) => (p, "zip"),
        Err(zip_err) => {
            // Fall back to binary scan. Surface the binary-scan error, but
            // chain the zip error for diagnostics.
            match extract_from_binary(input, output_dir) {
                Ok(p) => (p, "binary-scan"),
                Err(bin_err) => {
                    return Err(bin_err).with_context(|| {
                        format!(
                            "mpkg extraction failed (zip: {zip_err}; binary-scan also failed)"
                        )
                    })
                }
            }
        }
    };

    let size = fs::metadata(&out_path)
        .map(|m| m.len())
        .unwrap_or(0);

    Ok(MpkgResult {
        input: input.display().to_string(),
        output: out_path.display().to_string(),
        size,
        method: method.to_string(),
    })
}

/// Extract MP4 streams from a batch of MPKG files.
///
/// Processes files sequentially so the `on_progress` callback fires with
/// accurate `(current, total, message)` values after each file.
pub fn extract_mpkg_batch(
    inputs: &[PathBuf],
    output_dir: &Path,
    on_progress: impl Fn(usize, usize, &str) + Send + Sync,
) -> Result<Vec<MpkgResult>> {
    fs::create_dir_all(output_dir)
        .with_context(|| format!("failed to create output dir: {}", output_dir.display()))?;

    let total = inputs.len();
    let mut results = Vec::with_capacity(total);

    for (i, input) in inputs.iter().enumerate() {
        let name = input
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("<mpkg>");
        on_progress(i, total, name);

        match extract_mpkg(input, output_dir) {
            Ok(r) => results.push(r),
            Err(e) => {
                // Surface the failing file path + error but keep going so a
                // single bad file doesn't abort the whole batch.
                let msg = format!("{name}: {e}");
                on_progress(i + 1, total, &msg);
            }
        }
    }

    on_progress(total, total, "done");
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    /// Build a minimal fake MP4 byte stream starting with a valid `ftyp`
    /// box (size 16, major brand `isom`).
    fn fake_mp4_bytes() -> Vec<u8> {
        let mut bytes = Vec::new();
        // box size = 16 (big-endian), tag = "ftyp", brand = "isom", then 4
        // bytes of minor version / padding to fill the box.
        bytes.extend_from_slice(&16u32.to_be_bytes());
        bytes.extend_from_slice(b"ftyp");
        bytes.extend_from_slice(b"isom");
        bytes.extend_from_slice(&[0u8; 4]); // minor version + padding
        // A fake `mdat` body so the stream has something to slice.
        bytes.extend_from_slice(b"\x00\x00\x00\x10mdatFAKEMDATPAYLOAD");
        bytes
    }

    #[test]
    fn ftyp_whitelist_matches_known_brands() {
        let bytes = {
            let mut b = Vec::new();
            b.extend_from_slice(&16u32.to_be_bytes());
            b.extend_from_slice(b"ftyp");
            b.extend_from_slice(b"mp42");
            b.extend_from_slice(&[0u8; 4]);
            b
        };
        assert!(looks_like_ftyp_at(&bytes, 0));
        // `isom` (used by fake_mp4_bytes) should also match.
        assert!(looks_like_ftyp_at(&fake_mp4_bytes(), 0));
    }

    #[test]
    fn ftyp_whitelist_rejects_unknown_brand() {
        let bytes = {
            let mut b = Vec::new();
            b.extend_from_slice(&16u32.to_be_bytes());
            b.extend_from_slice(b"ftyp");
            b.extend_from_slice(b"XXXX"); // not on whitelist
            b.extend_from_slice(&[0u8; 4]);
            b
        };
        assert!(!looks_like_ftyp_at(&bytes, 0));
    }

    #[test]
    fn ftyp_whitelist_rejects_non_ftyp() {
        let bytes = b"\x00\x00\x00\x10freeXXXXXXXX";
        assert!(!looks_like_ftyp_at(bytes, 0));
    }

    #[test]
    fn find_ftyp_skips_leading_garbage() {
        let mp4 = fake_mp4_bytes();
        let mut blob = b"GARBAGE_HEADER_NETEASE".to_vec();
        blob.extend_from_slice(&mp4);
        let off = find_ftyp_offset(&blob).expect("should find ftyp");
        assert_eq!(&blob[off + 4..off + 8], b"ftyp");
        assert_eq!(&blob[off + 8..off + 12], b"isom");
    }

    #[test]
    fn find_ftyp_returns_none_for_empty() {
        assert_eq!(find_ftyp_offset(b""), None);
        assert_eq!(find_ftyp_offset(b"short"), None);
    }

    #[test]
    fn binary_scan_extracts_mp4_from_raw_blob() {
        let dir = tempdir().unwrap();
        let mp4 = fake_mp4_bytes();
        let mut blob = b"NETEASE_MAGIC_HEADER_12345".to_vec();
        blob.extend_from_slice(&mp4);

        let in_path = dir.path().join("song.mpkg");
        fs::write(&in_path, &blob).unwrap();

        let out_dir = dir.path().join("out");
        let result = extract_mpkg(&in_path, &out_dir).expect("binary scan should succeed");
        assert_eq!(result.method, "binary-scan");

        let out_bytes = fs::read(&result.output).unwrap();
        // The extracted stream should start at the ftyp box and run to EOF.
        assert_eq!(&out_bytes[..4], &16u32.to_be_bytes());
        assert_eq!(&out_bytes[4..8], b"ftyp");
        assert_eq!(&out_bytes[8..12], b"isom");
    }

    #[test]
    fn zip_wrapper_extracts_named_mp4_entry() {
        let dir = tempdir().unwrap();
        let mp4 = fake_mp4_bytes();

        let zip_path = dir.path().join("wrapped.mpkg");
        let zip_file = File::create(&zip_path).unwrap();
        let mut writer = zip::ZipWriter::new(zip_file);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        writer
            .start_file("content.mp4", opts)
            .expect("start_file");
        writer.write_all(&mp4).expect("write mp4");
        // Add a decoy text entry to ensure we pick the .mp4 one.
        writer
            .start_file("readme.txt", opts)
            .expect("start_file txt");
        writer.write_all(b"hello").expect("write txt");
        let zip_file = writer.finish().expect("finish zip");
        drop(zip_file);

        let out_dir = dir.path().join("out");
        let result = extract_mpkg(&zip_path, &out_dir).expect("zip extract should succeed");
        assert_eq!(result.method, "zip");

        let out_bytes = fs::read(&result.output).unwrap();
        assert_eq!(&out_bytes[4..8], b"ftyp");
        assert_eq!(&out_bytes[8..12], b"isom");
    }

    #[test]
    fn zip_wrapper_falls_back_to_ftyp_magic_when_no_mp4_name() {
        let dir = tempdir().unwrap();
        let mp4 = fake_mp4_bytes();

        let zip_path = dir.path().join("noext.mpkg");
        let zip_file = File::create(&zip_path).unwrap();
        let mut writer = zip::ZipWriter::new(zip_file);
        let opts =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        // Entry has no .mp4 extension but its contents start with ftyp.
        writer.start_file("payload", opts).expect("start_file");
        writer.write_all(&mp4).expect("write payload");
        let zip_file = writer.finish().expect("finish zip");
        drop(zip_file);

        let out_dir = dir.path().join("out");
        let result = extract_mpkg(&zip_path, &out_dir).expect("zip ftyp fallback should succeed");
        assert_eq!(result.method, "zip");

        let out_bytes = fs::read(&result.output).unwrap();
        assert_eq!(&out_bytes[4..8], b"ftyp");
    }

    #[test]
    fn batch_reports_progress_and_collects_results() {
        let dir = tempdir().unwrap();
        let mp4 = fake_mp4_bytes();

        // One valid binary mpkg + one junk file that should fail.
        let mut blob = b"HDR".to_vec();
        blob.extend_from_slice(&mp4);
        let good = dir.path().join("a.mpkg");
        fs::write(&good, &blob).unwrap();
        let bad = dir.path().join("b.mpkg");
        fs::write(&bad, b"definitely not an mp4 and not a zip").unwrap();

        let out_dir = dir.path().join("out");
        let mut calls = Vec::new();
        let results = extract_mpkg_batch(&[good, bad], &out_dir, |cur, total, msg| {
            calls.push((cur, total, msg.to_string()));
        })
        .expect("batch should not hard-fail");

        assert_eq!(results.len(), 1, "only the valid mpkg should produce a result");
        assert_eq!(results[0].method, "binary-scan");
        // Progress should fire at least once per file plus a final "done".
        assert!(calls.iter().any(|(_, _, m)| m == "done"));
    }

    // Lightweight tempdir helper to avoid pulling in the `tempfile` dev-dep,
    // which isn't currently declared in Cargo.toml.
    fn tempdir() -> std::io::Result<TempDir> {
        TempDir::new()
    }

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> std::io::Result<Self> {
            let mut dir = std::env::temp_dir();
            dir.push(format!(
                "mpkg-test-{}-{}",
                std::process::id(),
                uuid::Uuid::new_v4()
            ));
            fs::create_dir_all(&dir)?;
            Ok(Self(dir))
        }
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}
