//! Image compression — JPEG via the `image` crate encoder, PNG via `imagequant`
//! (palette quantization).
//!
//! `mozjpeg-sys` was omitted from `Cargo.toml` (requires `nasm` at build time);
//! JPEG compression uses the `image` crate's `JpegEncoder::new_with_quality`
//! instead, which provides quality control via the standard libjpeg-derived
//! encoder.
//!
//! ## imagequant API notes
//!
//! `imagequant` 4.x uses `imagequant::new()` (returns `Attributes`) as the
//! entry point — NOT a `Quantizer` struct. The flow is:
//!   `Attributes::new_image(Vec<RGBA>, w, h, gamma)` → `Image`
//!   `Attributes::quantize(&mut image, max_colors)` → `QuantizationResult`
//!   `QuantizationResult::remapped(&mut image)` → `(Vec<RGBA>, Vec<u8>)`
//!
//! `imagequant::RGBA` is `rgb::Rgba<u8>` (`#[repr(C)]` with `r,g,b,a` fields),
//! which has the same layout as `image::Rgba<u8>` but is a distinct type.
//! Pixels must be converted explicitly.

use std::io::BufWriter;
use std::path::{Path, PathBuf};

use image::{ExtendedColorType, ImageEncoder};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

/// Compression options sent from the frontend.
#[derive(Debug, Clone, Deserialize)]
pub struct CompressOptions {
    /// Quality 1-100 (default 75). Applied to JPEG; ignored by lossless formats.
    pub quality: Option<u8>,
    /// `"jpeg"` | `"png"` | `"webp"`. If `None`, inferred from the input extension.
    pub format: Option<String>,
}

/// Result of compressing a single image.
#[derive(Debug, Clone, Serialize)]
pub struct CompressResult {
    pub input: String,
    pub output: String,
    pub original_size: u64,
    pub compressed_size: u64,
    /// `compressed_size / original_size` (lower is better).
    pub ratio: f32,
}

/// Compress a single image.
pub fn compress_image(
    input: &Path,
    output: &Path,
    opts: &CompressOptions,
) -> anyhow::Result<CompressResult> {
    let original_size = std::fs::metadata(input)?.len();
    let img = image::open(input)?;
    let quality = opts.quality.unwrap_or(75).clamp(1, 100);

    let format = opts.format.clone().unwrap_or_else(|| {
        match input.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).as_deref() {
            Some("jpg") | Some("jpeg") => "jpeg".into(),
            Some("png") => "png".into(),
            Some("webp") => "webp".into(),
            _ => "jpeg".into(),
        }
    });

    match format.as_str() {
        "jpeg" | "jpg" => {
            let rgb = img.to_rgb8();
            let (w, h) = rgb.dimensions();
            let mut writer = BufWriter::new(std::fs::File::create(output)?);
            let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut writer, quality);
            encoder.write_image(rgb.as_raw(), w, h, ExtendedColorType::Rgb8)?;
        }
        "png" => {
            compress_png(&img, output)?;
        }
        "webp" => {
            // `image` 0.25's WebP encoder is lossless-only; quality is ignored.
            let rgba = img.to_rgba8();
            let (w, h) = rgba.dimensions();
            let mut writer = BufWriter::new(std::fs::File::create(output)?);
            let encoder = image::codecs::webp::WebPEncoder::new_lossless(&mut writer);
            encoder.write_image(rgba.as_raw(), w, h, ExtendedColorType::Rgba8)?;
        }
        _ => anyhow::bail!("unsupported compression format: {}", format),
    }

    let compressed_size = std::fs::metadata(output)?.len();
    Ok(CompressResult {
        input: input.to_string_lossy().to_string(),
        output: output.to_string_lossy().to_string(),
        original_size,
        compressed_size,
        ratio: compressed_size as f32 / original_size.max(1) as f32,
    })
}

/// Quantize an image to ≤256 colors via `imagequant`, then re-encode as RGB8 PNG.
///
/// The `image` crate cannot write indexed (palette) PNGs directly, so the
/// quantized palette is expanded back to RGB8 before PNG encoding. The size
/// reduction comes from the fact that a 256-color image compresses better
/// under DEFLATE than the original full-color image.
fn compress_png(img: &image::DynamicImage, output: &Path) -> anyhow::Result<()> {
    let rgba = img.to_rgba8();
    let (w, h) = (rgba.width() as usize, rgba.height() as usize);

    // Convert image::Rgba<u8> pixels → imagequant::RGBA (rgb::Rgba<u8>).
    // Both are #[repr(C)] with 4 × u8 fields but distinct types.
    let pixels: Vec<imagequant::RGBA> = rgba
        .pixels()
        .map(|p| imagequant::RGBA::new(p[0], p[1], p[2], p[3]))
        .collect();

    let mut attr = imagequant::new();
    attr.set_max_colors(256)?;
    let mut iq_image = attr.new_image(pixels, w, h, 0.0)?;
    // imagequant 4.x: `Attributes::quantize` takes only the image — max_colors
    // is set beforehand via `set_max_colors`.
    let mut res = attr.quantize(&mut iq_image)?;
    res.set_dithering_level(1.0)?;

    let (palette, indices) = res.remapped(&mut iq_image)?;

    // Expand palette indices → RGB8 buffer for PNG encoding.
    let mut rgb_buf = Vec::with_capacity(indices.len() * 3);
    for &idx in &indices {
        let p = &palette[idx as usize];
        rgb_buf.push(p.r);
        rgb_buf.push(p.g);
        rgb_buf.push(p.b);
    }

    let mut writer = BufWriter::new(std::fs::File::create(output)?);
    let encoder = image::codecs::png::PngEncoder::new(&mut writer);
    encoder.write_image(&rgb_buf, w as u32, h as u32, ExtendedColorType::Rgb8)?;
    Ok(())
}

/// Batch compress images in parallel using `rayon`.
///
/// `on_progress(current, total, message)` is called after each file completes.
pub fn compress_batch(
    inputs: &[PathBuf],
    output_dir: &Path,
    opts: &CompressOptions,
    on_progress: impl Fn(usize, usize, &str) + Send + Sync,
) -> anyhow::Result<Vec<CompressResult>> {
    let total = inputs.len();
    let results: Vec<_> = inputs
        .par_iter()
        .enumerate()
        .filter_map(|(i, input)| {
            let output = output_dir.join(format!(
                "compressed_{}",
                input.file_name()?.to_str()?
            ));
            let result = compress_image(input, &output, opts);
            on_progress(i + 1, total, &input.to_string_lossy());
            result.ok()
        })
        .collect();
    Ok(results)
}
