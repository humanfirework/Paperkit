//! Image-to-Base64 encoding utilities.
//!
//! The frontend has a pure-JS fallback (FileReader + canvas), but this module
//! provides an optional Rust-side encoder that can be called from Tauri
//! commands for server-side or batch use cases.

use std::path::Path;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};

/// Options for Base64 encoding.
#[derive(Debug, Clone, Deserialize)]
pub struct Base64Options {
    /// `"data-url"` (default) prepends `data:{mime};base64,`; `"raw"` returns
    /// just the Base64 string.
    pub format: Option<String>,
}

/// Result of Base64 encoding.
#[derive(Debug, Clone, Serialize)]
pub struct Base64Result {
    pub data: String,
    pub mime: String,
    pub size: usize,
}

/// Encode an image file to Base64.
pub fn image_to_base64(input: &Path, opts: &Base64Options) -> anyhow::Result<Base64Result> {
    let bytes = std::fs::read(input)?;
    let mime = guess_mime(input);
    let b64 = STANDARD.encode(&bytes);

    let data = match opts.format.as_deref().unwrap_or("data-url") {
        "raw" => b64,
        _ => format!("data:{};base64,{}", mime, b64),
    };

    Ok(Base64Result {
        data,
        mime,
        size: bytes.len(),
    })
}

/// Guess the MIME type from the file extension.
fn guess_mime(path: &Path) -> String {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .as_deref()
    {
        Some("png") => "image/png".into(),
        Some("jpg") | Some("jpeg") => "image/jpeg".into(),
        Some("gif") => "image/gif".into(),
        Some("webp") => "image/webp".into(),
        Some("svg") => "image/svg+xml".into(),
        Some("bmp") => "image/bmp".into(),
        _ => "application/octet-stream".into(),
    }
}
