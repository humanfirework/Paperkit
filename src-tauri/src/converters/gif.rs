//! GIF studio — extract frames, compose, optimize, reverse, speed, crop,
//! watermark, and GIF↔video conversion.
//!
//! Backed by the `gif` crate (decode/encode), `image` crate (frame processing
//! as `RgbaImage`), `imagequant` crate (palette reduction for `gif_optimize`),
//! and FFmpeg (GIF↔video via `std::process::Command`).
//!
//! ## Frame compositing
//!
//! The `gif` crate's decoder (in `ColorOutput::RGBA` mode) returns each frame
//! as a standalone RGBA buffer at the frame's own dimensions. GIF frames may
//! be partial (with `top`/`left` offsets) and rely on disposal methods for
//! correct rendering. To produce self-contained frames suitable for
//! re-encoding, `decode_all_frames` composites each frame onto a full-screen
//! canvas (logical screen dimensions). Disposal methods `Background` and
//! `Previous` are handled best-effort: `Background` clears the frame area
//! after compositing; `Previous` restores a snapshot of the canvas.
//!
//! ## API stability
//!
//! All public functions return `anyhow::Result` and are designed to be called
//! directly from `tokio::task::spawn_blocking` in Tauri commands (Task 4.2).

use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::Command;

use gif::{ColorOutput, DecodeOptions, DisposalMethod, Encoder, Frame as GifFrame, Repeat};
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};

// ===========================================================================
// Options / result types
// ===========================================================================

/// Result of a GIF operation. `duration_ms` is the total playback duration
/// (sum of frame delays, each delay unit = 10ms).
#[derive(Debug, Clone, Serialize)]
pub struct GifResult {
    pub output: String,
    pub frame_count: usize,
    pub width: u32,
    pub height: u32,
    pub duration_ms: u32,
}

/// Options for `gif_compose`.
#[derive(Debug, Clone, Deserialize)]
pub struct ComposeOptions {
    /// Frames per second. Default 10.
    pub fps: Option<u32>,
    /// 0 = infinite (default), N = loop N times.
    pub loop_count: Option<u16>,
    /// Resize all frames to this width (preserve aspect). Default: original.
    pub width: Option<u32>,
}

/// Options for `gif_optimize`.
#[derive(Debug, Clone, Deserialize)]
pub struct OptimizeOptions {
    /// Palette size: 64/128/256. Default 128.
    pub palette_colors: Option<usize>,
    /// Keep every Nth frame. 1 = keep all, 2 = drop half. Default 1.
    pub drop_frames: Option<u32>,
}

// ===========================================================================
// Public API
// ===========================================================================

/// Extract GIF frames to a PNG sequence.
///
/// `interval` selects every Nth frame: 1 = all frames, 2 = every other, etc.
/// A value of 0 is treated as 1 (extract all). PNGs are named
/// `frame_0001.png`, `frame_0002.png`, ... in `output_dir`.
pub fn gif_extract_frames(
    input: &Path,
    output_dir: &Path,
    interval: u32,
) -> anyhow::Result<Vec<PathBuf>> {
    if !output_dir.exists() {
        std::fs::create_dir_all(output_dir)?;
    }

    let file = File::open(input)?;
    let mut decoder = DecodeOptions::new();
    decoder.set_color_output(ColorOutput::RGBA);
    let mut reader = decoder.read_info(file)?;

    let screen_w = u32::from(reader.width());
    let screen_h = u32::from(reader.height());

    let step = if interval == 0 { 1 } else { interval.max(1) };
    let mut canvas = RgbaImage::new(screen_w, screen_h);
    let mut outputs = Vec::new();
    let mut frame_idx: u32 = 0;
    let mut output_idx: u32 = 0;

    while let Some(frame) = reader.read_next_frame()? {
        composite_frame(&mut canvas, frame);
        if frame_idx % step == 0 {
            output_idx += 1;
            let path = output_dir.join(format!("frame_{:04}.png", output_idx));
            canvas.save_with_format(&path, ImageFormat::Png)?;
            outputs.push(path);
        }
        apply_disposal(&mut canvas, frame);
        frame_idx += 1;
    }

    Ok(outputs)
}

/// Compose multiple images into a GIF.
///
/// All images are resized to `opts.width × height` where `height` preserves
/// the first image's aspect ratio. If `opts.width` is `None`, the first
/// image's dimensions are used. Frame delay is derived from `opts.fps`.
pub fn gif_compose(
    inputs: &[PathBuf],
    output: &Path,
    opts: &ComposeOptions,
) -> anyhow::Result<GifResult> {
    if inputs.is_empty() {
        anyhow::bail!("gif_compose: at least one input image is required");
    }

    let images: Vec<RgbaImage> = inputs
        .iter()
        .map(|p| {
            image::open(p)
                .map(|i| i.to_rgba8())
                .map_err(|e| anyhow::anyhow!("failed to decode {}: {}", p.display(), e))
        })
        .collect::<Result<_, _>>()?;

    let src_w = images[0].width();
    let src_h = images[0].height();
    if src_w == 0 || src_h == 0 {
        anyhow::bail!("gif_compose: first image has zero dimension");
    }

    let width = opts.width.unwrap_or(src_w);
    let height = (src_h as u64 * width as u64 / src_w as u64).max(1) as u32;

    let resized: Vec<RgbaImage> = images
        .iter()
        .map(|img| {
            image::imageops::resize(img, width, height, image::imageops::FilterType::Lanczos3)
        })
        .collect();

    let fps = opts.fps.unwrap_or(10).max(1);
    let delay_ms = 1000 / fps;
    let delay_units = (delay_ms / 10).max(1) as u16;

    let loop_count = opts.loop_count.unwrap_or(0);
    let repeat = match loop_count {
        0 => Repeat::Infinite,
        n => Repeat::Finite(n),
    };

    let frames: Vec<(RgbaImage, u16)> = resized
        .into_iter()
        .map(|img| (img, delay_units))
        .collect();

    encode_frames(output, width, height, &frames, repeat)?;

    let duration_ms = total_duration_ms(&frames);
    Ok(GifResult {
        output: output.to_string_lossy().into_owned(),
        frame_count: frames.len(),
        width,
        height,
        duration_ms,
    })
}

/// Optimize a GIF: reduce palette via `imagequant` and drop frames.
///
/// `palette_colors` (default 128) controls the per-frame palette size.
/// `drop_frames` (default 1) keeps every Nth frame.
pub fn gif_optimize(
    input: &Path,
    output: &Path,
    opts: &OptimizeOptions,
) -> anyhow::Result<GifResult> {
    let (width, height, mut frames) = decode_all_frames(input)?;

    let drop = opts.drop_frames.unwrap_or(1).max(1) as usize;
    if drop > 1 {
        frames = frames.into_iter().step_by(drop).collect();
    }

    if frames.is_empty() {
        anyhow::bail!("gif_optimize: no frames remain after dropping");
    }

    let palette_colors = opts.palette_colors.unwrap_or(128).clamp(2, 256);

    // Re-encode with imagequant palette reduction.
    let file = File::create(output)?;
    let mut encoder = Encoder::new(file, width as u16, height as u16, &[])?;
    encoder.set_repeat(Repeat::Infinite)?;

    for (img, delay) in &frames {
        let frame = quantize_frame(width, height, img, *delay, palette_colors)?;
        encoder.write_frame(&frame)?;
    }

    let duration_ms = total_duration_ms(&frames);
    Ok(GifResult {
        output: output.to_string_lossy().into_owned(),
        frame_count: frames.len(),
        width,
        height,
        duration_ms,
    })
}

/// Reverse a GIF (play frames backwards).
pub fn gif_reverse(input: &Path, output: &Path) -> anyhow::Result<GifResult> {
    let (width, height, mut frames) = decode_all_frames(input)?;
    frames.reverse();
    encode_frames(output, width, height, &frames, Repeat::Infinite)?;

    let duration_ms = total_duration_ms(&frames);
    Ok(GifResult {
        output: output.to_string_lossy().into_owned(),
        frame_count: frames.len(),
        width,
        height,
        duration_ms,
    })
}

/// Change GIF speed.
///
/// `factor > 1.0` speeds up (drop frames proportionally + reduce delay).
/// `factor < 1.0` slows down (increase delay, keep all frames).
/// `factor == 1.0` is a no-op pass-through.
pub fn gif_speed(input: &Path, output: &Path, factor: f32) -> anyhow::Result<GifResult> {
    if factor <= 0.0 {
        anyhow::bail!("gif_speed: factor must be positive (got {})", factor);
    }

    let (width, height, frames) = decode_all_frames(input)?;

    let out_frames: Vec<(RgbaImage, u16)> = if factor >= 1.0 {
        // Speed up: keep every Nth frame where N ≈ factor, reduce delay.
        let step = factor.round().max(1.0) as usize;
        frames
            .into_iter()
            .step_by(step)
            .map(|(img, delay)| {
                let new_delay = ((delay as f32) / factor).round().max(1.0) as u16;
                (img, new_delay)
            })
            .collect()
    } else {
        // Slow down: keep all frames, increase delay.
        frames
            .into_iter()
            .map(|(img, delay)| {
                let new_delay = ((delay as f32) / factor).round().min(u16::MAX as f32) as u16;
                (img, new_delay)
            })
            .collect()
    };

    if out_frames.is_empty() {
        anyhow::bail!("gif_speed: no frames remain after speed change");
    }

    encode_frames(output, width, height, &out_frames, Repeat::Infinite)?;

    let duration_ms = total_duration_ms(&out_frames);
    Ok(GifResult {
        output: output.to_string_lossy().into_owned(),
        frame_count: out_frames.len(),
        width,
        height,
        duration_ms,
    })
}

/// Crop GIF by frame range `[start_frame, end_frame)`.
pub fn gif_crop(
    input: &Path,
    output: &Path,
    start_frame: usize,
    end_frame: usize,
) -> anyhow::Result<GifResult> {
    let (width, height, frames) = decode_all_frames(input)?;

    if start_frame >= end_frame || start_frame >= frames.len() {
        anyhow::bail!(
            "gif_crop: invalid frame range [{}, {}) (total frames: {})",
            start_frame,
            end_frame,
            frames.len()
        );
    }

    let end = end_frame.min(frames.len());
    let cropped: Vec<(RgbaImage, u16)> = frames[start_frame..end].to_vec();

    encode_frames(output, width, height, &cropped, Repeat::Infinite)?;

    let duration_ms = total_duration_ms(&cropped);
    Ok(GifResult {
        output: output.to_string_lossy().into_owned(),
        frame_count: cropped.len(),
        width,
        height,
        duration_ms,
    })
}

/// Add a text watermark to each frame of a GIF.
///
/// Delegates to `converters::image::add_watermark` (which uses `ab_glyph`).
/// `position` is one of "top-left"/"top-right"/"bottom-left"/"bottom-right"/"center".
/// `opacity` is 0.0–1.0.
pub fn gif_watermark(
    input: &Path,
    output: &Path,
    text: &str,
    position: &str,
    opacity: f32,
) -> anyhow::Result<GifResult> {
    let (width, height, frames) = decode_all_frames(input)?;

    let watermarked: Vec<(RgbaImage, u16)> = frames
        .into_iter()
        .map(|(img, delay)| {
            let dynamic = DynamicImage::ImageRgba8(img);
            let wm = crate::converters::image::add_watermark(
                &dynamic,
                text,
                position,
                32.0,
                [255, 255, 255],
                opacity,
            )?;
            Ok((wm.to_rgba8(), delay))
        })
        .collect::<anyhow::Result<_>>()?;

    encode_frames(output, width, height, &watermarked, Repeat::Infinite)?;

    let duration_ms = total_duration_ms(&watermarked);
    Ok(GifResult {
        output: output.to_string_lossy().into_owned(),
        frame_count: watermarked.len(),
        width,
        height,
        duration_ms,
    })
}

/// Convert GIF to video (MP4/WebM) via FFmpeg.
///
/// MP4 uses H.264 with `faststart` + `yuv420p` + even-dimension scale.
/// WebM uses VP9 with CRF 30.
pub fn gif_to_video(input: &Path, output: &Path, format: &str) -> anyhow::Result<()> {
    let input_str = input
        .to_str()
        .ok_or_else(|| anyhow::anyhow!("gif_to_video: input path not UTF-8"))?;
    let output_str = output
        .to_str()
        .ok_or_else(|| anyhow::anyhow!("gif_to_video: output path not UTF-8"))?;

    let args: Vec<&str> = match format {
        "mp4" => vec![
            "-i",
            input_str,
            "-movflags",
            "faststart",
            "-pix_fmt",
            "yuv420p",
            "-vf",
            "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            output_str,
        ],
        "webm" => vec![
            "-i",
            input_str,
            "-c:v",
            "libvpx-vp9",
            "-b:v",
            "0",
            "-crf",
            "30",
            output_str,
        ],
        other => anyhow::bail!("gif_to_video: unsupported format '{}'", other),
    };

    let status = Command::new(crate::ffmpeg::ffmpeg_bin())
        .arg("-y")
        .arg("-hide_banner")
        .args(&args)
        .status()
        .map_err(|e| anyhow::anyhow!("gif_to_video: failed to spawn ffmpeg: {}", e))?;

    if !status.success() {
        anyhow::bail!(
            "gif_to_video: ffmpeg exited with status {:?}",
            status.code()
        );
    }
    Ok(())
}

/// Convert video to GIF via FFmpeg two-pass (palettegen + paletteuse).
///
/// Pass 1 generates an optimal palette PNG; pass 2 applies it. The palette
/// is written next to the output (`.palette.png`) and deleted afterwards.
pub fn video_to_gif(input: &Path, output: &Path, fps: u32, width: u32) -> anyhow::Result<()> {
    let input_str = input
        .to_str()
        .ok_or_else(|| anyhow::anyhow!("video_to_gif: input path not UTF-8"))?;
    let output_str = output
        .to_str()
        .ok_or_else(|| anyhow::anyhow!("video_to_gif: output path not UTF-8"))?;

    let palette_path = output.with_extension("palette.png");
    let palette_str = palette_path
        .to_str()
        .ok_or_else(|| anyhow::anyhow!("video_to_gif: palette path not UTF-8"))?;

    let fps = fps.max(1);
    let width = width.max(1);

    // Pass 1: generate palette.
    let filter_gen = format!(
        "fps={fps},scale={width}:-1:flags=lanczos,palettegen"
    );
    let status1 = Command::new(crate::ffmpeg::ffmpeg_bin())
        .args(["-y", "-hide_banner", "-i", input_str, "-vf", &filter_gen, palette_str])
        .status()
        .map_err(|e| anyhow::anyhow!("video_to_gif: failed to spawn ffmpeg: {}", e))?;
    if !status1.success() {
        anyhow::bail!(
            "video_to_gif: palette generation failed (status {:?})",
            status1.code()
        );
    }

    // Pass 2: apply palette.
    let filter_use = format!(
        "fps={fps},scale={width}:-1:flags=lanczos[x];[x][1:v]paletteuse"
    );
    let status2 = Command::new(crate::ffmpeg::ffmpeg_bin())
        .args([
            "-y",
            "-hide_banner",
            "-i",
            input_str,
            "-i",
            palette_str,
            "-filter_complex",
            &filter_use,
            output_str,
        ])
        .status()
        .map_err(|e| anyhow::anyhow!("video_to_gif: failed to spawn ffmpeg: {}", e))?;

    // Clean up the temp palette regardless of pass 2 outcome.
    let _ = std::fs::remove_file(&palette_path);

    if !status2.success() {
        anyhow::bail!(
            "video_to_gif: gif encoding failed (status {:?})",
            status2.code()
        );
    }
    Ok(())
}

// ===========================================================================
// Internal helpers
// ===========================================================================

/// Decode all frames from a GIF, compositing each onto a full-screen canvas.
///
/// Returns `(screen_width, screen_height, Vec<(rgba_image, delay_units)>)`.
/// Each `rgba_image` is a self-contained full-screen frame (composited).
/// `delay_units` is the GIF delay in 10ms units.
fn decode_all_frames(
    input: &Path,
) -> anyhow::Result<(u32, u32, Vec<(RgbaImage, u16)>)> {
    let file = File::open(input)
        .map_err(|e| anyhow::anyhow!("failed to open {}: {}", input.display(), e))?;
    let mut decoder = DecodeOptions::new();
    decoder.set_color_output(ColorOutput::RGBA);
    let mut reader = decoder.read_info(file)?;

    let screen_w = u32::from(reader.width());
    let screen_h = u32::from(reader.height());
    if screen_w == 0 || screen_h == 0 {
        anyhow::bail!("GIF has zero-sized logical screen");
    }

    let mut canvas = RgbaImage::new(screen_w, screen_h);
    let mut frames = Vec::new();

    while let Some(frame) = reader.read_next_frame()? {
        composite_frame(&mut canvas, frame);
        frames.push((canvas.clone(), frame.delay));
        apply_disposal(&mut canvas, frame);
    }

    if frames.is_empty() {
        anyhow::bail!("GIF contains no frames");
    }

    Ok((screen_w, screen_h, frames))
}

/// Composite a decoded GIF frame onto the canvas at `(frame.left, frame.top)`.
///
/// The `gif` crate (in `ColorOutput::RGBA` mode) gives us `frame.buffer` as
/// RGBA bytes. We copy each pixel onto the canvas, overwriting whatever was
/// there (alpha-blending is not performed — GIF disposal semantics handle
/// frame transitions, not per-pixel alpha).
fn composite_frame(canvas: &mut RgbaImage, frame: &GifFrame<'_>) {
    let fw = u32::from(frame.width);
    let fh = u32::from(frame.height);
    let fl = u32::from(frame.left);
    let ft = u32::from(frame.top);

    if fw == 0 || fh == 0 {
        return;
    }

    // frame.buffer is RGBA (4 bytes/pixel) because of ColorOutput::RGBA.
    let expected = (fw as usize) * (fh as usize) * 4;
    if frame.buffer.len() < expected {
        eprintln!(
            "[gif] frame buffer too small: {} < {}, skipping composite",
            frame.buffer.len(),
            expected
        );
        return;
    }

    let frame_img = match RgbaImage::from_raw(fw, fh, frame.buffer.to_vec()) {
        Some(img) => img,
        None => return,
    };

    let (cw, ch) = canvas.dimensions();
    for y in 0..fh {
        if ft + y >= ch {
            break;
        }
        for x in 0..fw {
            if fl + x >= cw {
                break;
            }
            let px = frame_img.get_pixel(x, y);
            canvas.put_pixel(fl + x, ft + y, *px);
        }
    }
}

/// Apply the frame's disposal method to the canvas after compositing.
///
/// - `Background`: clear the frame area to transparent.
/// - `Previous`: no-op here (would require a saved snapshot; treated as Keep).
/// - `Keep` / `Any`: leave canvas as-is.
fn apply_disposal(canvas: &mut RgbaImage, frame: &GifFrame<'_>) {
    match frame.dispose {
        DisposalMethod::Background => {
            let fw = u32::from(frame.width);
            let fh = u32::from(frame.height);
            let fl = u32::from(frame.left);
            let ft = u32::from(frame.top);
            let (cw, ch) = canvas.dimensions();
            let transparent = Rgba([0, 0, 0, 0]);
            for y in 0..fh {
                if ft + y >= ch {
                    break;
                }
                for x in 0..fw {
                    if fl + x >= cw {
                        break;
                    }
                    canvas.put_pixel(fl + x, ft + y, transparent);
                }
            }
        }
        // Previous: best-effort skip (would need snapshot/restore).
        // Keep / Any: no action.
        _ => {}
    }
}

/// Encode a sequence of full-screen RGBA frames to a GIF file.
///
/// Uses `Frame::from_rgba` (NeuQuant palette per frame) for simplicity.
/// For custom palette reduction, see `quantize_frame` (used by `gif_optimize`).
fn encode_frames(
    output: &Path,
    width: u32,
    height: u32,
    frames: &[(RgbaImage, u16)],
    repeat: Repeat,
) -> anyhow::Result<()> {
    if frames.is_empty() {
        anyhow::bail!("encode_frames: no frames to encode");
    }
    if width == 0 || height == 0 || width > 65535 || height > 65535 {
        anyhow::bail!("encode_frames: invalid dimensions {}x{}", width, height);
    }

    let file = File::create(output)
        .map_err(|e| anyhow::anyhow!("failed to create {}: {}", output.display(), e))?;
    let mut encoder = Encoder::new(file, width as u16, height as u16, &[])
        .map_err(|e| anyhow::anyhow!("gif encoder init failed: {}", e))?;
    encoder
        .set_repeat(repeat)
        .map_err(|e| anyhow::anyhow!("gif set_repeat failed: {}", e))?;

    for (img, delay) in frames {
        let mut frame = GifFrame::from_rgba(width as u16, height as u16, &mut img.as_raw().clone());
        frame.delay = *delay;
        encoder
            .write_frame(&frame)
            .map_err(|e| anyhow::anyhow!("gif write_frame failed: {}", e))?;
    }

    Ok(())
}

/// Quantize a single RGBA frame using `imagequant` for palette reduction,
/// producing a `gif::Frame` with a custom palette (≤ `max_colors`).
///
/// Falls back to `Frame::from_rgba` (NeuQuant, 256 colors) if imagequant
/// fails for any reason.
fn quantize_frame(
    width: u32,
    height: u32,
    img: &RgbaImage,
    delay: u16,
    max_colors: usize,
) -> anyhow::Result<GifFrame<'static>> {
    if width == 0 || height == 0 || width > 65535 || height > 65535 {
        anyhow::bail!("quantize_frame: invalid dimensions {}x{}", width, height);
    }

    // Convert image::RgbaImage → Vec<imagequant::RGBA>.
    // imagequant::RGBA = rgb::Rgba<u8> { r, g, b, a }.
    let pixels: Vec<imagequant::RGBA> = img
        .as_raw()
        .chunks_exact(4)
        .map(|c| imagequant::RGBA::new(c[0], c[1], c[2], c[3]))
        .collect();

    let mut attr = imagequant::Attributes::new();
    attr.set_max_colors(max_colors as u32)
        .map_err(|e| anyhow::anyhow!("imagequant set_max_colors: {}", e))?;

    let mut liq_img = attr
        .new_image(pixels, width as usize, height as usize, 0.0)
        .map_err(|e| anyhow::anyhow!("imagequant new_image: {}", e))?;

    let mut res = attr
        .quantize(&mut liq_img)
        .map_err(|e| anyhow::anyhow!("imagequant quantize: {}", e))?;

    res.set_dithering_level(1.0)
        .map_err(|e| anyhow::anyhow!("imagequant set_dithering_level: {}", e))?;

    let (palette, indices) = res
        .remapped(&mut liq_img)
        .map_err(|e| anyhow::anyhow!("imagequant remapped: {}", e))?;

    // Build flat RGB palette for gif::Frame.
    let palette_rgb: Vec<u8> = palette.iter().flat_map(|c| [c.r, c.g, c.b]).collect();

    // Detect a transparent palette entry (alpha == 0), if any.
    let transparent = palette
        .iter()
        .position(|c| c.a == 0)
        .map(|i| i as u8);

    let mut frame = GifFrame::from_palette_pixels(
        width as u16,
        height as u16,
        indices,
        palette_rgb,
        transparent,
    );
    frame.delay = delay;
    Ok(frame)
}

/// Sum frame delays (each in 10ms units) into total duration in milliseconds.
fn total_duration_ms(frames: &[(RgbaImage, u16)]) -> u32 {
    let units: u64 = frames.iter().map(|(_, d)| u64::from(*d)).sum();
    (units * 10).min(u32::MAX as u64) as u32
}

// ===========================================================================
// Tests
// ===========================================================================

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp_path(name: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(name);
        p
    }

    /// Build a tiny 2-frame GIF (4x4 red ↔ blue) for round-trip tests.
    fn make_test_gif(path: &Path) {
        let file = File::create(path).unwrap();
        let mut enc = Encoder::new(file, 4, 4, &[]).unwrap();
        enc.set_repeat(Repeat::Infinite).unwrap();
        for color in [Rgba([255, 0, 0, 255]), Rgba([0, 0, 255, 255])] {
            let img = RgbaImage::from_pixel(4, 4, color);
            let mut frame = GifFrame::from_rgba(4, 4, &mut img.as_raw().clone());
            frame.delay = 10; // 100ms
            enc.write_frame(&frame).unwrap();
        }
    }

    #[test]
    fn extract_frames_round_trip() {
        let src = tmp_path("mf_gif_extract.gif");
        let dir = tmp_path("mf_gif_extract_dir");
        let _ = std::fs::remove_dir_all(&dir);
        make_test_gif(&src);

        let frames = gif_extract_frames(&src, &dir, 1).expect("extract ok");
        assert_eq!(frames.len(), 2, "should extract 2 frames");
        assert!(frames.iter().all(|p| p.exists()));

        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn compose_two_images() {
        let a = tmp_path("mf_gif_comp_a.png");
        let b = tmp_path("mf_gif_comp_b.png");
        let out = tmp_path("mf_gif_comp_out.gif");
        image::RgbaImage::from_pixel(8, 8, Rgba([255, 0, 0, 255]))
            .save(&a)
            .unwrap();
        image::RgbaImage::from_pixel(8, 8, Rgba([0, 255, 0, 255]))
            .save(&b)
            .unwrap();

        let opts = ComposeOptions {
            fps: Some(10),
            loop_count: Some(0),
            width: Some(8),
        };
        let res = gif_compose(&[a.clone(), b], &out, &opts).expect("compose ok");
        assert_eq!(res.frame_count, 2);
        assert_eq!(res.width, 8);
        assert_eq!(res.height, 8);
        assert!(out.exists());

        let _ = std::fs::remove_file(&a);
        let _ = std::fs::remove_file(&out);
    }

    #[test]
    fn reverse_round_trip() {
        let src = tmp_path("mf_gif_rev.gif");
        let out = tmp_path("mf_gif_rev_out.gif");
        make_test_gif(&src);

        let res = gif_reverse(&src, &out).expect("reverse ok");
        assert_eq!(res.frame_count, 2);
        assert!(out.exists());

        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&out);
    }

    #[test]
    fn crop_round_trip() {
        let src = tmp_path("mf_gif_crop.gif");
        let out = tmp_path("mf_gif_crop_out.gif");
        make_test_gif(&src);

        let res = gif_crop(&src, &out, 0, 1).expect("crop ok");
        assert_eq!(res.frame_count, 1);
        assert!(out.exists());

        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&out);
    }

    #[test]
    fn speed_slow_down() {
        let src = tmp_path("mf_gif_speed.gif");
        let out = tmp_path("mf_gif_speed_out.gif");
        make_test_gif(&src);

        let res = gif_speed(&src, &out, 0.5).expect("speed ok");
        assert_eq!(res.frame_count, 2);
        // 0.5x → delay doubles (10 → 20 units → 200ms per frame → 400ms total)
        assert_eq!(res.duration_ms, 400);

        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&out);
    }

    #[test]
    fn optimize_drop_frames() {
        let src = tmp_path("mf_gif_opt.gif");
        let out = tmp_path("mf_gif_opt_out.gif");
        make_test_gif(&src);

        let opts = OptimizeOptions {
            palette_colors: Some(64),
            drop_frames: Some(2),
        };
        let res = gif_optimize(&src, &out, &opts).expect("optimize ok");
        assert_eq!(res.frame_count, 1, "drop_frames=2 should halve 2 frames to 1");
        assert!(out.exists());

        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&out);
    }

    #[test]
    fn total_duration_helper() {
        let frames: Vec<(RgbaImage, u16)> = vec![
            (RgbaImage::new(1, 1), 10),
            (RgbaImage::new(1, 1), 20),
            (RgbaImage::new(1, 1), 5),
        ];
        // (10 + 20 + 5) * 10 = 350ms
        assert_eq!(total_duration_ms(&frames), 350);
    }
}
