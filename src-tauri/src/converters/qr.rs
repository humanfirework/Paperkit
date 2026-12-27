//! QR code generation (`qrcode`) and parsing (`rqrr`).
//!
//! Supports text/URL/Wi-Fi/vCard → PNG/SVG generation, and image → text parsing.
//!
//! ## API notes
//!
//! - `qrcode` 0.14 has `image` and `svg` as default features, so both PNG and
//!   SVG rendering work out of the box.
//! - `rqrr` 0.7 uses `PreparedImage::prepare(img)` + `detect_grids()` +
//!   `Grid::decode()`, NOT the `ImageSearch` iterator pattern found in some
//!   older docs.

use std::path::Path;

use serde::{Deserialize, Serialize};

/// Options for QR code generation.
#[derive(Debug, Clone, Deserialize)]
pub struct QrGenerateOptions {
    /// Text or URL to encode.
    pub content: String,
    /// Output format: `"png"` | `"svg"`.
    pub output_format: String,
    /// Pixel size (min dimension), default 256.
    pub size: Option<u32>,
    /// Error correction level: `"L"` | `"M"` | `"Q"` | `"H"`, default `"M"`.
    pub error_correction: Option<String>,
    /// Quiet-zone margin in modules, default 4.
    pub margin: Option<u32>,
}

/// Result of QR code generation.
#[derive(Debug, Clone, Serialize)]
pub struct QrResult {
    pub output: String,
    pub format: String,
    pub size: u32,
}

/// Result of QR code parsing.
#[derive(Debug, Clone, Serialize)]
pub struct QrParseResult {
    pub text: String,
    /// Detected format: `"text"` | `"url"` | `"wifi"` | `"vcard"`.
    pub format: String,
}

/// Generate a QR code and write it to `output`.
///
/// PNG rendering uses the `image` crate via qrcode's `render::<Rgba<u8>>()`
/// integration; SVG rendering uses qrcode's built-in SVG renderer.
pub fn generate_qr(opts: &QrGenerateOptions, output: &Path) -> anyhow::Result<QrResult> {
    use qrcode::render::svg;
    use qrcode::{EcLevel, QrCode};

    let ec = match opts.error_correction.as_deref().unwrap_or("M") {
        "L" => EcLevel::L,
        "M" => EcLevel::M,
        "Q" => EcLevel::Q,
        "H" => EcLevel::H,
        _ => EcLevel::M,
    };

    let code = QrCode::with_error_correction_level(opts.content.as_bytes(), ec)?;
    let size = opts.size.unwrap_or(256);

    match opts.output_format.as_str() {
        "png" => {
            let image = code
                .render::<image::Rgba<u8>>()
                .min_dimensions(size, size)
                .build();
            image.save_with_format(output, image::ImageFormat::Png)?;
        }
        "svg" => {
            // qrcode 0.14: `svg::Color` is a tuple struct `Color(&str)`,
            // not `Color::new(&str)`. Default colors are black on white.
            let svg_string: String = code
                .render()
                .min_dimensions(size, size)
                .dark_color(svg::Color("#000000"))
                .light_color(svg::Color("#ffffff"))
                .build();
            std::fs::write(output, svg_string)?;
        }
        _ => anyhow::bail!("unsupported QR output format: {}", opts.output_format),
    }

    Ok(QrResult {
        output: output.to_string_lossy().to_string(),
        format: opts.output_format.clone(),
        size,
    })
}

/// Parse a QR code from an image file.
///
/// Uses `rqrr::PreparedImage` to detect QR grids in the (grayscale-converted)
/// image, then decodes the first successful grid.
pub fn parse_qr(input: &Path) -> anyhow::Result<QrParseResult> {
    let img = image::open(input)?.to_luma8();
    let mut prepared = rqrr::PreparedImage::prepare(img);
    let grids = prepared.detect_grids();

    for grid in grids {
        if let Ok((_meta, content)) = grid.decode() {
            let format = detect_qr_format(&content);
            return Ok(QrParseResult { text: content, format });
        }
    }

    anyhow::bail!("no QR code found in image")
}

/// Heuristically classify decoded QR text by its prefix.
fn detect_qr_format(text: &str) -> String {
    if text.starts_with("http://") || text.starts_with("https://") {
        "url".into()
    } else if text.starts_with("WIFI:") {
        "wifi".into()
    } else if text.starts_with("BEGIN:VCARD") {
        "vcard".into()
    } else {
        "text".into()
    }
}
