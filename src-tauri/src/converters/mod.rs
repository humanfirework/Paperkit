//! Nexus native Rust converters.
//!
//! Replaces the former Python sidecar (src-tauri/python/) with pure-Rust
//! implementations backed by the `image`, `aes`, `zip`, `lofty`, `lopdf`,
//! `gif`, `qrcode`, `subparse`, and `palette` crates.
//!
//! Notes on intentionally omitted crates:
//! - `pdfium-render` requires a prebuilt pdfium binary at runtime; PDF→image
//!   is implemented via a `lopdf`-based fallback (render page objects).
//! - `mozjpeg-sys` requires `nasm` at build time; JPEG compression uses the
//!   `image` crate's JPEG encoder with quality control instead.

use tauri::Emitter;

pub mod image;
pub mod ncm;
pub mod mpkg;
pub mod metadata;
pub mod archive;
pub mod pdf;
pub mod gif;
pub mod qr;
pub mod compress;
pub mod thumbnail;
pub mod subtitle;
pub mod palette;
pub mod base64;
pub mod scan;

/// Progress callback signature: `(current, total, message)`.
/// Tauri commands wrap this with `app.emit("convert://progress", ...)`.
pub type ProgressFn = Box<dyn Fn(usize, usize, &str) + Send + Sync>;

/// Helper to build a boxed progress closure that emits via Tauri.
pub fn make_progress_emitter(app: &tauri::AppHandle) -> ProgressFn {
    let app = app.clone();
    Box::new(move |current, total, message| {
        let _ = app.emit(
            "convert://progress",
            serde_json::json!({
                "current": current,
                "total": total,
                "message": message,
            }),
        );
    })
}
