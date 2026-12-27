//! Color palette extraction — histogram-based dominant color extraction.
//!
//! The `palette` crate is listed as a dependency in `Cargo.toml` for potential
//! color-space conversions, but the extraction algorithm here is a straightforward
//! histogram approach:
//!
//! 1. Quantize each pixel to 4 bits per channel (16 levels → 4096 buckets).
//! 2. Count occurrences of each quantized color in a `HashMap`.
//! 3. Sort by population (descending) and return the top `count` colors.
//!
//! This is simpler and more reliable than a full median-cut implementation,
//! and produces good results for typical images.

use std::collections::HashMap;
use std::path::Path;

use serde::Serialize;

/// A single extracted dominant color.
#[derive(Debug, Clone, Serialize)]
pub struct ColorInfo {
    pub hex: String,
    pub r: u8,
    pub g: u8,
    pub b: u8,
    /// Fraction of the image occupied by this color (0.0–1.0).
    pub population: f32,
}

/// Extract dominant colors from an image.
///
/// `count` is the maximum number of colors to return. The image is decoded
/// via the `image` crate, pixels are quantized to 4 bits per channel, and the
/// most populous colors are returned sorted by frequency.
pub fn extract_palette(input: &Path, count: usize) -> anyhow::Result<Vec<ColorInfo>> {
    let img = image::open(input)?.to_rgb8();
    let pixels = img.as_raw();

    // Quantize to 4 bits per channel (4096-color histogram) to group similar
    // colors together. `>> 4 << 4` snaps each channel to the nearest multiple
    // of 16.
    let mut histogram: HashMap<(u8, u8, u8), u32> = HashMap::new();
    for chunk in pixels.chunks(3) {
        if chunk.len() < 3 {
            continue;
        }
        let r = (chunk[0] >> 4) << 4;
        let g = (chunk[1] >> 4) << 4;
        let b = (chunk[2] >> 4) << 4;
        *histogram.entry((r, g, b)).or_insert(0) += 1;
    }

    let total = histogram.values().sum::<u32>() as f32;
    let mut sorted: Vec<_> = histogram.into_iter().collect();
    // Sort by count descending (most populous first).
    sorted.sort_by(|a, b| b.1.cmp(&a.1));

    let result = sorted
        .iter()
        .take(count)
        .map(|((r, g, b), cnt)| ColorInfo {
            hex: format!("#{:02X}{:02X}{:02X}", r, g, b),
            r: *r,
            g: *g,
            b: *b,
            population: *cnt as f32 / total,
        })
        .collect();

    Ok(result)
}
