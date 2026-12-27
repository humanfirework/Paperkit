//! Image conversion (PNG/JPG/WebP/BMP/GIF/ICO/TIFF/AVIF).
//!
//! Native Rust implementation backed by the `image` crate (with `avif` feature),
//! `imageproc` + `ab_glyph` for watermark text rendering, and `rayon` for batch
//! parallelism. Replaces the former Python sidecar image path.

use std::fs;
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

use image::imageops::{self, FilterType};
use image::{
    DynamicImage, ExtendedColorType, GenericImageView, ImageEncoder, ImageFormat, Rgba,
};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

// ---------------------------------------------------------------------------
// Embedded font for watermark text rendering.
//
// DejaVu Sans is a small (~340KB) open-source font suitable for embedding.
// Replace the file at `src-tauri/assets/fonts/watermark.ttf` to swap the font.
//
// `include_bytes!` of an empty file yields `&[]`; `FontRef::try_from_slice`
// then fails and `load_font()` returns `None`, which causes `add_watermark`
// to log a warning and return the image unchanged. This makes the watermark
// feature gracefully degrade when no real TTF is bundled.
// ---------------------------------------------------------------------------
const FONT_BYTES: &[u8] = include_bytes!("../../assets/fonts/watermark.ttf");

// ===========================================================================
// Options / result types
// ===========================================================================

/// Conversion options sent from the frontend.
#[derive(Debug, Clone, Deserialize)]
pub struct ImageOptions {
    /// Target format: "png" | "jpg" | "webp" | "bmp" | "gif" | "ico" | "tiff" | "avif"
    pub format: String,
    /// 1-100, for lossy formats (jpg/webp/avif).
    pub quality: Option<u8>,
    pub resize: Option<ResizeOpts>,
    /// 0/90/180/270
    pub rotate: Option<u32>,
    pub flip_h: Option<bool>,
    pub flip_v: Option<bool>,
    /// Default true. The `image` crate never writes EXIF anyway (see
    /// `convert_image`), so this flag is effectively always-on.
    pub strip_exif: Option<bool>,
    pub watermark: Option<WatermarkOpts>,
    /// Optional crop applied BEFORE resize, in source-image pixel coordinates.
    /// Per-file callers pass it for a single input so other files aren't cropped.
    #[serde(default)]
    pub crop: Option<CropOpts>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CropOpts {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ResizeOpts {
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// "fit" | "fill" | "exact", default "fit".
    pub mode: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct WatermarkOpts {
    pub text: String,
    /// "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center"
    pub position: String,
    /// Default 32.0.
    pub font_size: Option<f32>,
    /// Hex "#RRGGBB", default "#FFFFFF".
    pub color: Option<String>,
    /// 0.0-1.0, default 0.6.
    pub opacity: Option<f32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ConvertResult {
    pub input: String,
    pub output: String,
    pub input_size: u64,
    pub output_size: u64,
}

// ===========================================================================
// Public API
// ===========================================================================

/// Convert a single image.
///
/// Pipeline: decode → resize → rotate → flip → watermark → encode.
///
/// EXIF note: the `image` crate's encoders do not write EXIF metadata, so
/// re-encoding naturally strips any original EXIF. The `strip_exif` flag is
/// therefore effectively always-on; even `strip_exif == Some(false)` cannot
/// preserve EXIF because the image crate has no EXIF writer.
pub fn convert_image(
    input: &Path,
    output: &Path,
    opts: &ImageOptions,
) -> anyhow::Result<ConvertResult> {
    let input_size = fs::metadata(input)
        .map_err(|e| anyhow::anyhow!("failed to stat input {}: {}", input.display(), e))?
        .len();

    let format = parse_format(&opts.format)?;

    // --- Decode --------------------------------------------------------------
    let mut img = image::open(input)
        .map_err(|e| anyhow::anyhow!("failed to decode {}: {}", input.display(), e))?;

    // --- Crop (source-pixel space, before resize/rotate) ---------------------
    if let Some(c) = &opts.crop {
        if c.width == 0 || c.height == 0 {
            anyhow::bail!("crop width/height must be greater than 0");
        }
        let (iw, ih) = img.dimensions();
        if c.x >= iw || c.y >= ih {
            anyhow::bail!(
                "crop origin ({}, {}) outside image bounds {}x{}",
                c.x,
                c.y,
                iw,
                ih
            );
        }
        let cw = c.width.min(iw - c.x);
        let ch = c.height.min(ih - c.y);
        img = img.crop_imm(c.x, c.y, cw, ch);
    }

    // --- Resize --------------------------------------------------------------
    if let Some(r) = &opts.resize {
        img = resize_image(img, r);
    }

    // --- Rotate --------------------------------------------------------------
    if let Some(deg) = opts.rotate {
        img = match deg {
            0 => img,
            90 => image::imageops::rotate90(&img).into(),
            180 => image::imageops::rotate180(&img).into(),
            270 => image::imageops::rotate270(&img).into(),
            other => {
                anyhow::bail!(
                    "unsupported rotate angle: {} (expected 0/90/180/270)",
                    other
                )
            }
        };
    }

    // --- Flip (in-place mutation on owned DynamicImage) ----------------------
    // flip_h -> flip_horizontal_in_place; flip_v -> flip_vertical_in_place.
    if opts.flip_h.unwrap_or(false) {
        imageops::flip_horizontal_in_place(&mut img);
    }
    if opts.flip_v.unwrap_or(false) {
        imageops::flip_vertical_in_place(&mut img);
    }

    // --- Watermark -----------------------------------------------------------
    if let Some(wm) = &opts.watermark {
        let color = parse_color(wm.color.as_deref().unwrap_or("#FFFFFF"))?;
        img = add_watermark(
            &img,
            &wm.text,
            &wm.position,
            wm.font_size.unwrap_or(32.0),
            color,
            wm.opacity.unwrap_or(0.6).clamp(0.0, 1.0),
        )?;
    }

    // --- Encode --------------------------------------------------------------
    // EXIF stripping: see function-level note — re-encoding via the `image`
    // crate's encoders never writes EXIF, so metadata is always stripped.
    write_image(&img, output, format, opts)?;

    let output_size = fs::metadata(output)
        .map_err(|e| anyhow::anyhow!("failed to stat output {}: {}", output.display(), e))?
        .len();

    Ok(ConvertResult {
        input: input.to_string_lossy().into_owned(),
        output: output.to_string_lossy().into_owned(),
        input_size,
        output_size,
    })
}

/// Batch convert with rayon parallelism. `on_progress(current, total, msg)` is
/// called per file (after each file is attempted, success or failure).
///
/// Error policy: per-file errors are logged to stderr via `eprintln!` and the
/// offending file is skipped; the returned `Vec` contains only successful
/// conversions. The batch never fails as a whole unless `output_dir` cannot be
/// created.
pub fn convert_batch(
    inputs: &[PathBuf],
    output_dir: &Path,
    opts: &ImageOptions,
    on_progress: impl Fn(usize, usize, &str) + Send + Sync,
) -> anyhow::Result<Vec<ConvertResult>> {
    if !output_dir.exists() {
        fs::create_dir_all(output_dir).map_err(|e| {
            anyhow::anyhow!(
                "failed to create output dir {}: {}",
                output_dir.display(),
                e
            )
        })?;
    }

    let total = inputs.len();
    // Pre-allocate unique output names serially to eliminate TOCTOU collisions
    // when inputs from different folders share the same file stem.
    let mut used = std::collections::HashSet::new();
    let planned: Vec<PathBuf> = inputs
        .iter()
        .map(|input| {
            output_dir.join(make_output_name(input, output_dir, &opts.format, &mut used))
        })
        .collect();

    // Parallel map: each input → result. `on_progress` is invoked inside the
    // worker closure; it must be `Send + Sync` (enforced by the signature).
    let results: Vec<anyhow::Result<ConvertResult>> = inputs
        .par_iter()
        .zip(planned.par_iter())
        .enumerate()
        .map(|(i, (input, output))| {
            let result = convert_image(input, output, opts);
            on_progress(i + 1, total, &input.to_string_lossy());
            result
        })
        .collect();

    // Collect successes; log per-file errors without aborting the batch.
    let mut successes = Vec::with_capacity(results.len());
    for r in results {
        match r {
            Ok(c) => successes.push(c),
            Err(e) => eprintln!("[image] batch convert error: {:#}", e),
        }
    }
    Ok(successes)
}

/// Add a text watermark to an image (used internally + by GIF module).
///
/// If no embedded font is available (the `watermark.ttf` asset is empty or
/// invalid), the watermark is silently skipped and the input image is returned
/// unchanged. A warning is logged to stderr.
pub fn add_watermark(
    img: &DynamicImage,
    text: &str,
    position: &str,
    font_size: f32,
    color: [u8; 3],
    opacity: f32,
) -> anyhow::Result<DynamicImage> {
    if text.is_empty() {
        return Ok(img.clone());
    }

    let font = match load_font() {
        Some(f) => f,
        None => {
            eprintln!(
                "[image] watermark skipped: no embedded font available \
                 (drop a TTF at src-tauri/assets/fonts/watermark.ttf)"
            );
            return Ok(img.clone());
        }
    };

    let mut canvas = img.to_rgba8();
    let (img_w, img_h) = canvas.dimensions();

    let scale = ab_glyph::PxScale {
        x: font_size,
        y: font_size,
    };
    // `text_size` returns `(u32, u32)` in imageproc 0.24; widen to i32 so we
    // can subtract margins and clamp to non-negative coordinates.
    let (text_w_u, text_h_u) = imageproc::drawing::text_size(scale, &font, text);
    let text_w = text_w_u as i32;
    let text_h = text_h_u as i32;

    // Margin from edges: ~20% of font size, min 4px.
    let margin = (font_size * 0.2).max(4.0) as i32;
    let (x, y) = compute_position(
        position,
        img_w as i32,
        img_h as i32,
        text_w,
        text_h,
        margin,
    );

    let alpha = (opacity.clamp(0.0, 1.0) * 255.0).round() as u8;
    let draw_color = Rgba([color[0], color[1], color[2], alpha]);

    imageproc::drawing::draw_text_mut(
        &mut canvas,
        draw_color,
        x,
        y,
        scale,
        &font,
        text,
    );

    Ok(DynamicImage::ImageRgba8(canvas))
}

// ===========================================================================
// Internal helpers
// ===========================================================================

fn parse_format(format: &str) -> anyhow::Result<ImageFormat> {
    Ok(match format.to_lowercase().as_str() {
        "png" => ImageFormat::Png,
        "jpg" | "jpeg" => ImageFormat::Jpeg,
        "webp" => ImageFormat::WebP,
        "bmp" => ImageFormat::Bmp,
        "gif" => ImageFormat::Gif,
        "ico" => ImageFormat::Ico,
        "tiff" | "tif" => ImageFormat::Tiff,
        "avif" => ImageFormat::Avif,
        // HEIC/HEIF are not supported by `image` 0.25 (no `Heif` variant and no
        // heic feature). Surface an explicit error so the frontend can map it.
        "heic" | "heif" => anyhow::bail!(
            "HEIC/HEIF encoding is not supported by the image crate (use AVIF, JPG, or WebP)"
        ),
        other => anyhow::bail!("unsupported format: {}", other),
    })
}

fn load_font() -> Option<ab_glyph::FontRef<'static>> {
    ab_glyph::FontRef::try_from_slice(FONT_BYTES).ok()
}

fn parse_color(hex: &str) -> anyhow::Result<[u8; 3]> {
    let hex = hex.trim_start_matches('#');
    if hex.len() != 6 {
        anyhow::bail!("invalid color hex (expected #RRGGBB): {}", hex);
    }
    let r = u8::from_str_radix(&hex[0..2], 16)
        .map_err(|e| anyhow::anyhow!("invalid red channel: {}", e))?;
    let g = u8::from_str_radix(&hex[2..4], 16)
        .map_err(|e| anyhow::anyhow!("invalid green channel: {}", e))?;
    let b = u8::from_str_radix(&hex[4..6], 16)
        .map_err(|e| anyhow::anyhow!("invalid blue channel: {}", e))?;
    Ok([r, g, b])
}

/// Resize a `DynamicImage` according to `ResizeOpts`.
///
/// - "fit" (default): preserve aspect ratio, fit entirely within width×height.
/// - "fill": preserve aspect ratio, fill width×height, crop overflow.
/// - "exact": force exact width×height (may distort).
///
/// If only one of width/height is set, scale proportionally to that dimension
/// (regardless of mode). Uses `Lanczos3` for quality.
fn resize_image(img: DynamicImage, r: &ResizeOpts) -> DynamicImage {
    let (w, h) = img.dimensions();
    let target_w = r.width;
    let target_h = r.height;

    // No target dimensions: nothing to do.
    if target_w.is_none() && target_h.is_none() {
        return img;
    }

    let mode = r.mode.as_deref().unwrap_or("fit");

    // "fill": preserve aspect ratio, crop overflow via DynamicImage::resize_to_fill.
    // Requires both dims; otherwise fall through to proportional resize.
    if mode == "fill" {
        if let (Some(tw), Some(th)) = (target_w, target_h) {
            return img.resize_to_fill(tw, th, FilterType::Lanczos3);
        }
    }

    // "exact": force exact dims (may distort). Requires both dims; otherwise
    // fall through to proportional resize.
    if mode == "exact" {
        if let (Some(tw), Some(th)) = (target_w, target_h) {
            return img.resize_exact(tw, th, FilterType::Lanczos3);
        }
    }

    // "fit" (default) and single-dimension cases: proportional scale.
    let (new_w, new_h) = compute_proportional(w, h, target_w, target_h);
    if new_w == w && new_h == h {
        return img;
    }
    img.resize(new_w, new_h, FilterType::Lanczos3)
}

/// Compute proportional dimensions. If both target dims are set, fits within
/// the box preserving aspect ratio. If only one is set, scales to that dim.
fn compute_proportional(
    w: u32,
    h: u32,
    target_w: Option<u32>,
    target_h: Option<u32>,
) -> (u32, u32) {
    match (target_w, target_h) {
        (Some(tw), Some(th)) => {
            let rw = tw as f64 / w as f64;
            let rh = th as f64 / h as f64;
            let r = rw.min(rh);
            let nw = ((w as f64) * r).round().max(1.0) as u32;
            let nh = ((h as f64) * r).round().max(1.0) as u32;
            (nw, nh)
        }
        (Some(tw), None) => {
            let r = tw as f64 / w as f64;
            (tw, ((h as f64) * r).round().max(1.0) as u32)
        }
        (None, Some(th)) => {
            let r = th as f64 / h as f64;
            (((w as f64) * r).round().max(1.0) as u32, th)
        }
        (None, None) => (w, h),
    }
}

/// Compute top-left (x, y) for the watermark text rect given a position name.
/// Clamps to non-negative so text never draws off-canvas.
fn compute_position(
    position: &str,
    img_w: i32,
    img_h: i32,
    text_w: i32,
    text_h: i32,
    margin: i32,
) -> (i32, i32) {
    match position {
        "top-left" => (margin, margin),
        "top-right" => ((img_w - text_w - margin).max(margin), margin),
        "bottom-left" => (margin, (img_h - text_h - margin).max(margin)),
        "bottom-right" => (
            (img_w - text_w - margin).max(margin),
            (img_h - text_h - margin).max(margin),
        ),
        "center" => (
            ((img_w - text_w) / 2).max(0),
            ((img_h - text_h) / 2).max(0),
        ),
        other => {
            eprintln!(
                "[image] unknown watermark position '{}' (defaulting to top-left)",
                other
            );
            (margin, margin)
        }
    }
}

/// Build a unique output filename within `output_dir`, also avoiding names
/// already reserved earlier in the same batch (`used`).
fn make_output_name(
    input: &Path,
    output_dir: &Path,
    format: &str,
    used: &mut std::collections::HashSet<String>,
) -> String {
    let stem = input
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "output".to_string());

    let mut name = format!("{}.{}", stem, format);
    let mut i = 1;
    while used.contains(&name.to_lowercase()) || output_dir.join(&name).exists() {
        name = format!("{}_{}.{}", stem, i, format);
        i += 1;
    }
    used.insert(name.to_lowercase());
    name
}

/// Encode `img` to `output` in `format`. Quality is honored for JPEG/WebP/AVIF
/// via their respective encoders; all other formats use the default `image`
/// crate writer.
fn write_image(
    img: &DynamicImage,
    output: &Path,
    format: ImageFormat,
    opts: &ImageOptions,
) -> anyhow::Result<()> {
    let file = fs::File::create(output)
        .map_err(|e| anyhow::anyhow!("failed to create output {}: {}", output.display(), e))?;
    let mut buf = BufWriter::new(file);

    match format {
        ImageFormat::Jpeg => {
            // JPEG has no alpha channel; flatten to RGB8.
            let rgb = img.to_rgb8();
            let (w, h) = rgb.dimensions();
            let q = opts.quality.unwrap_or(85).clamp(1, 100);
            let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, q);
            enc.write_image(rgb.as_raw(), w, h, ExtendedColorType::Rgb8)
                .map_err(|e| anyhow::anyhow!("jpeg encode failed: {}", e))?;
        }
        ImageFormat::WebP => {
            // `image` 0.25's WebPEncoder only exposes `new_lossless` (lossy
            // encoding needs `libwebp`). Quality is ignored — WebP output is
            // always lossless here.
            let rgba = img.to_rgba8();
            let (w, h) = rgba.dimensions();
            let enc = image::codecs::webp::WebPEncoder::new_lossless(&mut buf);
            enc.write_image(rgba.as_raw(), w, h, ExtendedColorType::Rgba8)
                .map_err(|e| anyhow::anyhow!("webp encode failed: {}", e))?;
        }
        ImageFormat::Avif => {
            // AvifEncoder::new_with_speed_quality(w, speed, quality) — both
            // u8. Speed 0 = slowest/best, quality 0-100.
            let rgba = img.to_rgba8();
            let (w, h) = rgba.dimensions();
            let q = opts.quality.unwrap_or(80).clamp(1, 100);
            let enc = image::codecs::avif::AvifEncoder::new_with_speed_quality(&mut buf, 4, q);
            enc.write_image(rgba.as_raw(), w, h, ExtendedColorType::Rgba8)
                .map_err(|e| anyhow::anyhow!("avif encode failed: {}", e))?;
        }
        _ => {
            // Default path: PNG, BMP, GIF, ICO, TIFF.
            // HEIC/HEIF encoding is unsupported by `image` 0.25 — `parse_format`
            // returns an error before we get here.
            img.write_to(&mut buf, format)
                .map_err(|e| anyhow::anyhow!("encode {:?} failed: {}", format, e))?;
        }
    }

    buf.flush()
        .map_err(|e| anyhow::anyhow!("failed to flush {}: {}", output.display(), e))?;
    Ok(())
}

// ===========================================================================
// Tests (Task 0.2.5)
// ===========================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use image::RgbImage;

    fn make_test_img(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_pixel(w, h, image::Rgb([200, 50, 50])))
    }

    fn tmp_path(name: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(name);
        p
    }

    fn png_opts(format: &str) -> ImageOptions {
        ImageOptions {
            format: format.into(),
            quality: None,
            resize: None,
            rotate: None,
            flip_h: None,
            flip_v: None,
            strip_exif: Some(true),
            watermark: None,
            crop: None,
        }
    }

    /// 0.2.5: PNG → JPG round-trip.
    #[test]
    fn png_to_jpg() {
        let src = tmp_path("mf_test_png_to_jpg.png");
        let dst = tmp_path("mf_test_png_to_jpg_out.jpg");
        let img = make_test_img(32, 32);
        img.save_with_format(&src, ImageFormat::Png).unwrap();

        let mut opts = png_opts("jpg");
        opts.quality = Some(90);
        let res = convert_image(&src, &dst, &opts).expect("convert ok");
        assert!(dst.exists(), "output file should exist");
        assert!(res.output_size > 0);
        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&dst);
    }

    /// Parallel batch converts same-stem files from two folders into distinct outputs.
    #[test]
    fn batch_same_stem_inputs_do_not_collide() {
        let root = std::env::temp_dir().join(format!("pk-image-batch-{}", uuid::Uuid::new_v4()));
        let d1 = root.join("one");
        let d2 = root.join("two");
        let out = root.join("out");
        std::fs::create_dir_all(&d1).unwrap();
        std::fs::create_dir_all(&d2).unwrap();
        let p1 = d1.join("same.png");
        let p2 = d2.join("same.png");
        make_test_img(16, 16).save_with_format(&p1, ImageFormat::Png).unwrap();
        make_test_img(16, 16).save_with_format(&p2, ImageFormat::Png).unwrap();

        let results = convert_batch(&[p1, p2], &out, &png_opts("webp"), |_, _, _| {}).unwrap();
        assert_eq!(results.len(), 2);
        assert_ne!(results[0].output, results[1].output);
        assert!(std::path::Path::new(&results[0].output).exists());
        assert!(std::path::Path::new(&results[1].output).exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Crop box in source pixels is applied and out-of-bounds origin is rejected.
    #[test]
    fn crop_applies_source_rect_and_rejects_out_of_bounds() {
        let src = tmp_path("pk_test_crop_src.png");
        let dst = tmp_path("pk_test_crop_out.png");
        make_test_img(100, 50).save_with_format(&src, ImageFormat::Png).unwrap();

        let mut opts = png_opts("png");
        opts.crop = Some(CropOpts { x: 10, y: 5, width: 30, height: 20 });
        convert_image(&src, &dst, &opts).expect("crop convert ok");
        assert_eq!(image::open(&dst).unwrap().dimensions(), (30, 20));

        opts.crop = Some(CropOpts { x: 150, y: 0, width: 10, height: 10 });
        assert!(convert_image(&src, &dst, &opts).is_err());
        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&dst);
    }

    /// 0.2.5: JPEG → WebP.
    #[test]
    fn jpg_to_webp() {
        let src = tmp_path("mf_test_jpg_to_webp.jpg");
        let dst = tmp_path("mf_test_jpg_to_webp_out.webp");
        let img = make_test_img(48, 24);
        img.save_with_format(&src, ImageFormat::Jpeg).unwrap();

        let mut opts = png_opts("webp");
        opts.quality = Some(80);
        convert_image(&src, &dst, &opts).expect("convert ok");
        assert!(dst.exists());
        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&dst);
    }

    /// 0.2.5: rotate 90° swaps width/height.
    #[test]
    fn rotate_90_swaps_dims() {
        let src = tmp_path("mf_test_rot90.png");
        let dst = tmp_path("mf_test_rot90_out.png");
        let img = make_test_img(40, 20);
        img.save_with_format(&src, ImageFormat::Png).unwrap();

        let mut opts = png_opts("png");
        opts.rotate = Some(90);
        convert_image(&src, &dst, &opts).expect("convert ok");
        let out = image::open(&dst).expect("read output");
        assert_eq!(
            out.dimensions(),
            (20, 40),
            "90° rotation should swap dims"
        );
        let _ = std::fs::remove_file(&src);
        let _ = std::fs::remove_file(&dst);
    }

    /// 0.2.5: watermark position helper — no font available → graceful skip,
    /// image returned unchanged.
    #[test]
    fn watermark_no_font_skips_gracefully() {
        let img = make_test_img(64, 64);
        let out = add_watermark(&img, "hello", "center", 32.0, [255, 255, 255], 0.6)
            .expect("should not error even without font");
        assert_eq!(out.dimensions(), (64, 64));
    }

    /// 0.2.5: resize "fit" preserves aspect ratio within the box.
    #[test]
    fn resize_fit_preserves_aspect() {
        let img = make_test_img(100, 50);
        let r = ResizeOpts {
            width: Some(40),
            height: Some(40),
            mode: Some("fit".into()),
        };
        let out = resize_image(img, &r);
        // 100x50 fit into 40x40 → scale 0.4 → 40x20
        assert_eq!(out.dimensions(), (40, 20));
    }

    /// 0.2.5: resize "exact" forces exact dims.
    #[test]
    fn resize_exact_forces_dims() {
        let img = make_test_img(100, 50);
        let r = ResizeOpts {
            width: Some(30),
            height: Some(30),
            mode: Some("exact".into()),
        };
        let out = resize_image(img, &r);
        assert_eq!(out.dimensions(), (30, 30));
    }

    /// 0.2.5: parse_format accepts canonical + alias names.
    #[test]
    fn parse_format_aliases() {
        assert_eq!(parse_format("png").unwrap(), ImageFormat::Png);
        assert_eq!(parse_format("JPG").unwrap(), ImageFormat::Jpeg);
        assert_eq!(parse_format("jpeg").unwrap(), ImageFormat::Jpeg);
        assert_eq!(parse_format("tif").unwrap(), ImageFormat::Tiff);
        assert_eq!(parse_format("tiff").unwrap(), ImageFormat::Tiff);
        assert!(parse_format("xyz").is_err());
    }

    /// 0.2.5: parse_color handles #RRGGBB and RRGGBB.
    #[test]
    fn parse_color_hex() {
        assert_eq!(parse_color("#FF8800").unwrap(), [255, 136, 0]);
        assert_eq!(parse_color("00ff00").unwrap(), [0, 255, 0]);
        assert!(parse_color("#abc").is_err());
        assert!(parse_color("#GGGGGG").is_err());
    }

    /// 0.2.5: compute_position covers all named positions.
    #[test]
    fn watermark_position_layout() {
        let (x, y) = compute_position("top-left", 100, 100, 20, 10, 5);
        assert_eq!((x, y), (5, 5));
        let (x, y) = compute_position("top-right", 100, 100, 20, 10, 5);
        assert_eq!((x, y), (75, 5));
        let (x, y) = compute_position("bottom-right", 100, 100, 20, 10, 5);
        assert_eq!((x, y), (75, 85));
        let (x, y) = compute_position("center", 100, 100, 20, 10, 5);
        assert_eq!((x, y), (40, 45));
    }
}
