//! Video thumbnail extraction via FFmpeg subprocess.
//!
//! Two modes:
//! - `"even"` (default): take `count` frames at 1 fps (first `count` seconds
//!   of the video). True even distribution across the full video would require
//!   `ffprobe` to get the duration first; this simpler approach avoids the
//!   `ffprobe` dependency.
//! - `"sprite"`: generate a single sprite-sheet image by tiling the extracted
//!   frames into a grid.
//!
//! ## Limitations
//!
//! Without `ffprobe`, the `"even"` mode samples the first `count` seconds at
//! 1 fps rather than distributing thumbnails across the entire video duration.
//! A future enhancement could shell out to `ffprobe` to get the duration and
//! compute `fps = count / duration` for true even distribution.

use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};

/// Thumbnail generation options.
#[derive(Debug, Clone, Deserialize)]
pub struct ThumbnailOptions {
    /// Number of thumbnails to extract, default 10.
    pub count: Option<u32>,
    /// `"even"` | `"sprite"`, default `"even"`.
    pub mode: Option<String>,
    /// Thumbnail width in pixels (height auto-scales), default 320.
    pub width: Option<u32>,
}

/// Result of thumbnail generation.
#[derive(Debug, Clone, Serialize)]
pub struct ThumbnailResult {
    pub outputs: Vec<String>,
    pub count: usize,
}

/// Generate thumbnails from a video file.
pub fn generate_thumbnails(
    input: &Path,
    output_dir: &Path,
    opts: &ThumbnailOptions,
) -> anyhow::Result<ThumbnailResult> {
    let count = opts.count.unwrap_or(10);
    let width = opts.width.unwrap_or(320);
    let mode = opts.mode.as_deref().unwrap_or("even");

    let mut outputs = Vec::new();

    match mode {
        "sprite" => {
            // Tile `count` frames into a grid: cols = ceil(sqrt(count)),
            // rows = ceil(count / cols). Frames are sampled at 1 fps.
            let cols = (count as f32).sqrt().ceil() as u32;
            let rows = (count + cols - 1) / cols;
            let output = output_dir.join("sprite.jpg");
            let filter = format!(
                "fps=1,scale={w}:-1,tile={cols}x{rows}",
                w = width,
                cols = cols,
                rows = rows
            );
            run_ffmpeg(&[
                "-i",
                &input.to_string_lossy(),
                "-vf",
                &filter,
                "-frames:v",
                "1",
                "-y",
                &output.to_string_lossy(),
            ])?;
            outputs.push(output.to_string_lossy().to_string());
        }
        _ => {
            // "even" mode: take `count` frames at 1 fps. This samples the first
            // `count` seconds of the video (one frame per second). True even
            // distribution would require ffprobe for duration.
            let pattern = output_dir.join("thumb_%03d.jpg");
            let filter = format!("fps=1,scale={w}:-1", w = width);
            run_ffmpeg(&[
                "-i",
                &input.to_string_lossy(),
                "-vf",
                &filter,
                "-vframes",
                &count.to_string(),
                "-y",
                &pattern.to_string_lossy(),
            ])?;
            // Collect the generated files (thumb_001.jpg .. thumb_NNN.jpg).
            for i in 1..=count {
                let path = output_dir.join(format!("thumb_{:03}.jpg", i));
                if path.exists() {
                    outputs.push(path.to_string_lossy().to_string());
                }
            }
        }
    }

    Ok(ThumbnailResult {
        count: outputs.len(),
        outputs,
    })
}

/// Run an `ffmpeg` command, returning an error on non-zero exit status.
fn run_ffmpeg(args: &[&str]) -> anyhow::Result<()> {
    let status = Command::new(crate::ffmpeg::ffmpeg_bin()).args(args).status()?;
    if !status.success() {
        anyhow::bail!("ffmpeg exited with status {}", status);
    }
    Ok(())
}
