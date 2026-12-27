//! FFmpeg integration layer.
//!
//! Wraps the system `ffmpeg` CLI: builds common argument sets, runs the
//! process, and parses `time=HH:MM:SS.ms` progress lines from stderr to drive
//! the `on_progress` callback.
//!
//! Stage 0: `total` is parsed from ffmpeg's `Duration:` banner (falls back
//! to `0` if unknown); progress callbacks receive `(current_ms, total_ms, line)`.

use std::io::{BufRead, BufReader, Read};
use std::process::{Command, Stdio};
use std::sync::RwLock;
use std::time::Instant;

use once_cell::sync::Lazy;
use crate::FFmpegResult;

/// User-configured ffmpeg executable. The frontend pushes the value from
/// Settings → FFmpeg path via the `set_ffmpeg_path` command; when unset/blank
/// we fall back to `ffmpeg` resolved from the system PATH.
static FFMPEG_BIN: Lazy<RwLock<Option<String>>> = Lazy::new(|| RwLock::new(None));

/// Set (or clear, with `None`/blank) the ffmpeg executable path.
pub fn set_ffmpeg_bin(path: Option<String>) {
    let cleaned = path
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    if let Ok(mut guard) = FFMPEG_BIN.write() {
        *guard = cleaned;
    }
}

/// Resolve the ffmpeg executable to spawn. Shared by every module that
/// invokes ffmpeg (audio/video conversion, GIF, thumbnails).
pub fn ffmpeg_bin() -> String {
    FFMPEG_BIN
        .read()
        .ok()
        .and_then(|g| g.clone())
        .unwrap_or_else(|| "ffmpeg".to_string())
}

/// Run `ffmpeg` with the given args, streaming progress via `on_progress`.
///
/// `on_progress(current_ms, total_ms, message)` is invoked for each parsed
/// `time=` line on stderr as it arrives — the frontend therefore sees
/// progress in real time, not only after ffmpeg exits. Both stdout and stderr
/// are still captured in full and returned via `FFmpegResult` for diagnostics.
pub fn run_ffmpeg<F>(args: Vec<String>, mut on_progress: F) -> Result<FFmpegResult, String>
where
    F: FnMut(u64, u64, &str),
{
    let started = Instant::now();
    let mut cmd = Command::new(ffmpeg_bin());
    // -y: overwrite output without prompting (non-interactive safe).
    // -hide_banner -nostats: reduce noise; we parse progress from stderr anyway.
    cmd.arg("-y").arg("-hide_banner").arg("-nostats");
    for a in &args {
        cmd.arg(a);
    }

    // Pipe both stdout and stderr so we can stream stderr line-by-line while
    // still collecting the full stdout payload for the return value.
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("failed to spawn ffmpeg: {e}"))?;

    // Take stderr first so we can read it progressively; stdout is drained
    // concurrently below to avoid the OS pipe buffer filling up and blocking
    // ffmpeg when it writes a large amount to stdout.
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "ffmpeg stderr missing".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "ffmpeg stdout missing".to_string())?;

    // Drain stdout on a worker thread so the bytes don't pile up in the OS
    // pipe buffer (which would stall ffmpeg). We join it below for the bytes.
    let stdout_handle = std::thread::spawn(move || -> Vec<u8> {
        let mut buf = Vec::new();
        let mut reader = BufReader::new(stdout);
        // Read in 8 KiB chunks; ignore errors (process may close abruptly).
        let mut chunk = vec![0u8; 8 * 1024];
        loop {
            match reader.read(&mut chunk) {
                Ok(0) => break,
                Ok(n) => buf.extend_from_slice(&chunk[..n]),
                Err(_) => break,
            }
        }
        buf
    });

    // Stream stderr line-by-line, invoking on_progress for every `time=` line.
    // Track total duration from ffmpeg's `Duration: HH:MM:SS.ms` banner so the
    // UI gets a real percentage instead of `current / 0`.
    let stderr_reader = BufReader::new(stderr);
    let mut stderr_buf = String::new();
    let mut total_ms = 0u64;
    for line in stderr_reader.lines() {
        let line = match line {
            Ok(l) => l,
            Err(_) => break,
        };
        if total_ms == 0 {
            if let Some(d) = parse_duration_ms(&line) {
                if d > 0 {
                    total_ms = d;
                }
            }
        }
        if let Some(time_ms) = parse_time_ms(&line) {
            on_progress(time_ms, total_ms, &line);
        }
        stderr_buf.push_str(&line);
        stderr_buf.push('\n');
    }

    // Wait for the process to exit and capture its status code.
    let status = child
        .wait()
        .map_err(|e| format!("failed to wait for ffmpeg: {e}"))?;

    // Join the stdout drainer to recover the full captured bytes.
    let stdout_bytes = stdout_handle
        .join()
        .map_err(|_| "ffmpeg stdout collector panicked".to_string())?;

    let stdout = String::from_utf8_lossy(&stdout_bytes).into_owned();

    if !status.success() {
        return Ok(FFmpegResult {
            ok: false,
            stdout,
            stderr: stderr_buf,
            code: status.code(),
            duration_ms: started.elapsed().as_millis() as u64,
        });
    }

    Ok(FFmpegResult {
        ok: true,
        stdout,
        stderr: stderr_buf,
        code: status.code(),
        duration_ms: started.elapsed().as_millis() as u64,
    })
}

/// Parse `time=HH:MM:SS(.ms)?` from an ffmpeg stderr line into milliseconds.
fn parse_time_ms(line: &str) -> Option<u64> {
    let idx = line.find("time=")?;
    let rest = &line[idx + "time=".len()..];
    // Take characters valid in HH:MM:SS(.ms)
    let token: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == ':' || *c == '.')
        .collect();
    let token = token.trim_end_matches('.');
    let mut parts = token.split(':');
    let (h, m, s) = match (parts.next(), parts.next(), parts.next()) {
        (Some(h), Some(m), Some(s)) => (h, m, s),
        _ => return None,
    };
    let h: u64 = h.parse().ok()?;
    let m: u64 = m.parse().ok()?;
    // seconds may contain a fractional part
    let s_f: f64 = s.parse().ok()?;
    Some(h * 3_600_000 + m * 60_000 + (s_f * 1000.0) as u64)
}

/// Parse `Duration: HH:MM:SS(.ms)?` from ffmpeg's input header banner into
/// milliseconds. Returns `None` when the line has no Duration token.
fn parse_duration_ms(line: &str) -> Option<u64> {
    let idx = line.find("Duration:")?;
    let rest = line[idx + "Duration:".len()..].trim_start();
    let token: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == ':' || *c == '.')
        .collect();
    let token = token.trim_end_matches('.');
    let mut parts = token.split(':');
    let (h, m, s) = match (parts.next(), parts.next(), parts.next()) {
        (Some(h), Some(m), Some(s)) => (h, m, s),
        _ => return None,
    };
    let h: u64 = h.parse().ok()?;
    let m: u64 = m.parse().ok()?;
    let s_f: f64 = s.parse().ok()?;
    Some(h * 3_600_000 + m * 60_000 + (s_f * 1000.0) as u64)
}

// ---------------------------------------------------------------------------
// Command builders — return arg vectors ready to feed to `run_ffmpeg`.
// ---------------------------------------------------------------------------

/// Transcode a media file to a new container/codec/bitrate.
///
/// `codec` e.g. "libx264", "libvpx-vp9", "aac". `bitrate` e.g. "2M", "192k".
#[allow(clippy::too_many_arguments)]
pub fn transcode(
    input: &str,
    output: &str,
    video_codec: Option<&str>,
    audio_codec: Option<&str>,
    video_bitrate: Option<&str>,
    audio_bitrate: Option<&str>,
) -> Vec<String> {
    let mut args = vec!["-i".into(), input.into()];
    if let Some(c) = video_codec {
        args.push("-c:v".into());
        args.push(c.into());
    }
    if let Some(c) = audio_codec {
        args.push("-c:a".into());
        args.push(c.into());
    }
    if let Some(b) = video_bitrate {
        args.push("-b:v".into());
        args.push(b.into());
    }
    if let Some(b) = audio_bitrate {
        args.push("-b:a".into());
        args.push(b.into());
    }
    args.push(output.into());
    args
}

/// Extract the audio track from a media file into a standalone audio file.
pub fn extract_audio(
    input: &str,
    output: &str,
    codec: Option<&str>,
    bitrate: Option<&str>,
) -> Vec<String> {
    let mut args = vec!["-i".into(), input.into(), "-vn".into()]; // no video
    if let Some(c) = codec {
        args.push("-c:a".into());
        args.push(c.into());
    }
    if let Some(b) = bitrate {
        args.push("-b:a".into());
        args.push(b.into());
    }
    args.push(output.into());
    args
}

/// Clip a media file to `[start, end]`. `start`/`end` are ffmpeg time strings
/// like "00:00:10.000" or "10.5".
///
/// Uses **input-seek** mode (`-ss`/`-to` *before* `-i`) which is fast because
/// ffmpeg jumps directly to the nearest keyframe and skips decoding earlier
/// frames. Combined with `-c copy` (stream copy, no re-encode), this is the
/// fastest possible clip path. The trade-off: with H.264/H.265 the cut point
/// is aligned to the nearest preceding keyframe, so the actual start time may
/// be a few hundred milliseconds earlier than `start`. For frame-exact cuts
/// switch to output-seek (`-i input -ss start -to end`) and drop `-c copy` so
/// ffmpeg re-encodes from the previous keyframe. See ffmpeg docs on
/// "input seeking vs output seeking".
pub fn clip(input: &str, output: &str, start: &str, end: &str) -> Vec<String> {
    vec![
        "-ss".into(),
        start.into(),
        "-to".into(),
        end.into(),
        "-i".into(),
        input.into(),
        "-c".into(),
        "copy".into(),
        output.into(),
    ]
}

/// Convert a segment of a video into an animated GIF.
///
/// Pipeline: extract frames at `fps` scaled to `width` px wide, then assemble.
pub fn to_gif(
    input: &str,
    output: &str,
    start: &str,
    end: &str,
    fps: u32,
    width: u32,
) -> Vec<String> {
    let filter = format!("fps={fps},scale={width}:-1:flags=lanczos");
    vec![
        "-ss".into(),
        start.into(),
        "-to".into(),
        end.into(),
        "-i".into(),
        input.into(),
        "-vf".into(),
        filter,
        "-loop".into(),
        "0".into(),
        output.into(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_time_ms() {
        assert_eq!(parse_time_ms("frame= 1 time=00:01:23.45"), Some(83450));
        assert_eq!(parse_time_ms("time=01:00:00.000"), Some(3_600_000));
        assert_eq!(parse_time_ms("no time here"), None);
    }

    #[test]
    fn parses_duration_ms_from_banner() {
        assert_eq!(
            parse_duration_ms("  Duration: 00:03:25.12, start: 0.000000, bitrate: 192 kb/s"),
            Some(205_120)
        );
        assert_eq!(parse_duration_ms("  Duration: 01:00:00, start: 0"), Some(3_600_000));
        assert_eq!(parse_duration_ms("frame= 10 time=00:00:01.00"), None);
    }

    #[test]
    fn transcode_builder() {
        let a = transcode("in.mp4", "out.mkv", Some("libx264"), Some("aac"), Some("2M"), Some("192k"));
        assert!(a.contains(&"-i".into()) && a.contains(&"out.mkv".into()));
    }
}
