//! Paperkit — Rust main process entrypoint.
//!
//! Stage 0.8 — Tauri commands bridge the React frontend to the native Rust
//! converters in `src/converters/`. The former `invoke_sidecar` /
//! `sidecar://progress` plumbing (Python sidecar) is gone; each converter
//! operation is now its own `#[tauri::command]` that calls into a
//! `converters::*` module directly. Long-running/blocking converters run on
//! `tokio::task::spawn_blocking` so the Tauri event loop stays responsive,
//! and progress is reported via `app.emit("convert://progress", ...)`.

mod converters;
mod ffmpeg;
mod netease;
mod system;

use std::path::PathBuf;

use serde::Serialize;
use tauri::{Emitter, Manager, Window};

// ---------------------------------------------------------------------------
// Shared result/error types
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize)]
pub struct FFmpegResult {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
    pub code: Option<i32>,
    pub duration_ms: u64,
}

/// Audio metadata payload returned by `read_audio_metadata`.
///
/// Mirrors `converters::metadata::AudioMetadata` but is declared locally so
/// the Tauri command can return a stable, serialization-friendly shape
/// without leaking the `lofty` types across the IPC boundary.
#[derive(Debug, Serialize)]
pub struct Metadata {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub genre: Option<String>,
    pub year: Option<u32>,
    pub track: Option<u32>,
    pub duration: Option<f64>,
    pub cover_b64: Option<String>,
    pub cover_mime: Option<String>,
    pub format: Option<String>,
}

impl From<converters::metadata::AudioMetadata> for Metadata {
    fn from(m: converters::metadata::AudioMetadata) -> Self {
        Metadata {
            title: m.title,
            artist: m.artist,
            album: m.album,
            album_artist: m.album_artist,
            genre: m.genre,
            year: m.year,
            track: m.track,
            duration: m.duration,
            cover_b64: m.cover_b64,
            cover_mime: m.cover_mime,
            format: m.format,
        }
    }
}

// ---------------------------------------------------------------------------
// Window control commands (frameless window, custom titlebar)
// ---------------------------------------------------------------------------

#[tauri::command]
fn window_minimize(window: Window) -> Result<(), String> {
    window
        .minimize()
        .map_err(|e| format!("minimize failed: {e}"))
}

#[tauri::command]
fn window_maximize(window: Window) -> Result<(), String> {
    window
        .maximize()
        .map_err(|e| format!("maximize failed: {e}"))
}

#[tauri::command]
fn window_close(window: Window) -> Result<(), String> {
    window.close().map_err(|e| format!("close failed: {e}"))
}

/// Toggle maximize/unmaximize. Tauri 2's `Window` does not expose a single
/// `toggle_maximize` helper, so we read `is_maximized` and flip the state.
#[tauri::command]
fn window_toggle_maximize(window: Window) -> Result<(), String> {
    let maximized = window
        .is_maximized()
        .map_err(|e| format!("toggle_maximize (is_maximized) failed: {e}"))?;
    if maximized {
        window
            .unmaximize()
            .map_err(|e| format!("toggle_maximize (unmaximize) failed: {e}"))
    } else {
        window
            .maximize()
            .map_err(|e| format!("toggle_maximize (maximize) failed: {e}"))
    }
}

// ---------------------------------------------------------------------------
// FFmpeg bridge command
// ---------------------------------------------------------------------------

#[tauri::command]
fn invoke_ffmpeg(
    app: tauri::AppHandle,
    args: Vec<String>,
    job_id: Option<String>,
) -> Result<FFmpegResult, String> {
    match ffmpeg::run_ffmpeg(args, |current, total, message| {
        let _ = app.emit(
            "ffmpeg://progress",
            serde_json::json!({
                "current": current,
                "total": total,
                "message": message,
                "jobId": job_id.as_deref(),
            }),
        );
    }) {
        Ok(r) => Ok(r),
        Err(e) => Err(e),
    }
}

/// Update the ffmpeg executable used by every module (Settings → FFmpeg path).
/// Pass an empty string / null to fall back to `ffmpeg` from the system PATH.
#[tauri::command]
fn set_ffmpeg_path(path: Option<String>) {
    ffmpeg::set_ffmpeg_bin(path);
}

// ---------------------------------------------------------------------------
// Converter commands (Task 0.8)
//
// Each command wraps a `converters::*` function. Blocking work runs on
// `tokio::task::spawn_blocking` to keep the Tauri event loop responsive.
// Progress is emitted via `convert://progress` (see
// `converters::make_progress_emitter`).
// ---------------------------------------------------------------------------

/// Batch-convert images. Inputs are absolute paths; `output_dir` is created
/// if missing. Progress events fire on `convert://progress` per file.
#[tauri::command]
async fn convert_image(
    app: tauri::AppHandle,
    inputs: Vec<String>,
    output_dir: String,
    opts: converters::image::ImageOptions,
) -> Result<Vec<converters::image::ConvertResult>, String> {
    let app_for_progress = app.clone();
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        let progress = converters::make_progress_emitter(&app_for_progress);
        converters::image::convert_batch(&inputs, &PathBuf::from(output_dir), &opts, |c, t, m| {
            progress(c, t, m)
        })
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("convert_image join error: {e}"))?
}

/// Batch-decrypt NCM files. Returns one `NcmResult` per successful file.
#[tauri::command]
async fn convert_ncm(
    app: tauri::AppHandle,
    inputs: Vec<String>,
    opts: converters::ncm::NcmOptions,
) -> Result<Vec<converters::ncm::NcmResult>, String> {
    let app_for_progress = app.clone();
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        let progress = converters::make_progress_emitter(&app_for_progress);
        converters::ncm::convert_ncm_batch(&inputs, &opts, |c, t, m| progress(c, t, m))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("convert_ncm join error: {e}"))?
}

/// Batch-extract MP4 streams from MPKG files.
#[tauri::command]
async fn extract_mpkg(
    app: tauri::AppHandle,
    inputs: Vec<String>,
    output_dir: String,
) -> Result<Vec<converters::mpkg::MpkgResult>, String> {
    let app_for_progress = app.clone();
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        let progress = converters::make_progress_emitter(&app_for_progress);
        converters::mpkg::extract_mpkg_batch(&inputs, &PathBuf::from(output_dir), |c, t, m| {
            progress(c, t, m)
        })
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("extract_mpkg join error: {e}"))?
}

/// Read audio metadata via `lofty`. Used by the player + audio converter.
#[tauri::command]
async fn read_audio_metadata(
    _app: tauri::AppHandle,
    path: String,
) -> Result<Metadata, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let meta = converters::metadata::read_metadata(&PathBuf::from(path))
            .map_err(|e| e.to_string())?;
        Ok(Metadata::from(meta))
    })
    .await
    .map_err(|e| format!("read_audio_metadata join error: {e}"))?
}

/// Write audio metadata (title/artist/album/cover) to `path` in place.
#[tauri::command]
async fn write_audio_metadata(
    _app: tauri::AppHandle,
    path: String,
    metadata: converters::metadata::AudioMetadata,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::metadata::write_metadata(&PathBuf::from(path), &metadata)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("write_audio_metadata join error: {e}"))?
}

/// Compress files/dirs into an archive (zip/7z/tar/tar.gz).
#[tauri::command]
async fn archive_compress(
    _app: tauri::AppHandle,
    inputs: Vec<String>,
    output: String,
    opts: converters::archive::CompressOptions,
) -> Result<converters::archive::CompressResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        converters::archive::compress(&inputs, &PathBuf::from(output), &opts)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("archive_compress join error: {e}"))?
}

/// Extract an archive (zip/7z/tar/tar.gz) into `output_dir`.
#[tauri::command]
async fn archive_extract(
    _app: tauri::AppHandle,
    archive_path: String,
    output_dir: String,
    opts: converters::archive::ExtractOptions,
) -> Result<converters::archive::ExtractResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::archive::extract(
            &PathBuf::from(archive_path),
            &PathBuf::from(output_dir),
            &opts,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("archive_extract join error: {e}"))?
}

/// List archive entries without extracting.
#[tauri::command]
async fn archive_list(
    _app: tauri::AppHandle,
    archive_path: String,
    password: Option<String>,
) -> Result<Vec<converters::archive::ArchiveEntry>, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::archive::list_contents(&PathBuf::from(archive_path), password.as_deref())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("archive_list join error: {e}"))?
}

/// Merge multiple PDFs into one.
#[tauri::command]
async fn pdf_merge(
    _app: tauri::AppHandle,
    inputs: Vec<String>,
    output: String,
) -> Result<converters::pdf::PdfResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        converters::pdf::merge_pdfs(&inputs, &PathBuf::from(output)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("pdf_merge join error: {e}"))?
}

/// Split a PDF into one output file per page.
#[tauri::command]
async fn pdf_split(
    _app: tauri::AppHandle,
    input: String,
    output_dir: String,
) -> Result<Vec<converters::pdf::PdfResult>, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::pdf::split_pdf(&PathBuf::from(input), &PathBuf::from(output_dir))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("pdf_split join error: {e}"))?
}

/// Compress a PDF by re-encoding stream objects (best-effort).
#[tauri::command]
async fn pdf_compress(
    _app: tauri::AppHandle,
    input: String,
    output: String,
) -> Result<converters::pdf::PdfResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::pdf::compress_pdf(&PathBuf::from(input), &PathBuf::from(output))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("pdf_compress join error: {e}"))?
}

/// Convert images (PNG/JPG) into a single PDF, one image per page.
#[tauri::command]
async fn pdf_images_to_pdf(
    _app: tauri::AppHandle,
    inputs: Vec<String>,
    output: String,
) -> Result<converters::pdf::PdfResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        converters::pdf::images_to_pdf(&inputs, &PathBuf::from(output))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("pdf_images_to_pdf join error: {e}"))?
}

/// Convert PDF pages to images. NOT IMPLEMENTED — requires `pdfium-render`.
#[tauri::command]
async fn pdf_to_images(
    _app: tauri::AppHandle,
    input: String,
    output_dir: String,
    dpi: u32,
) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let paths = converters::pdf::pdf_to_images(&PathBuf::from(input), &PathBuf::from(output_dir), dpi)
            .map_err(|e| e.to_string())?;
        Ok(paths.into_iter().map(|p| p.to_string_lossy().into_owned()).collect())
    })
    .await
    .map_err(|e| format!("pdf_to_images join error: {e}"))?
}

// ---------------------------------------------------------------------------
// GIF studio commands (Task 4.2)
//
// Wraps the `converters::gif` module. Each sub-function (extract / compose /
// optimize / reverse / speed / crop / watermark / to-video) is its own command
// so the frontend can invoke them directly by name. GIF↔video conversion goes
// through FFmpeg subprocess inside the converter.
// ---------------------------------------------------------------------------

/// Extract GIF frames to a PNG sequence. Returns the absolute PNG paths.
#[tauri::command]
async fn gif_extract_frames(
    _app: tauri::AppHandle,
    input: String,
    output_dir: String,
    interval: u32,
) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let paths = converters::gif::gif_extract_frames(
            &PathBuf::from(input),
            &PathBuf::from(output_dir),
            interval,
        )
        .map_err(|e| e.to_string())?;
        Ok(paths.into_iter().map(|p| p.to_string_lossy().into_owned()).collect())
    })
    .await
    .map_err(|e| format!("gif_extract_frames join error: {e}"))?
}

/// Compose multiple images into a GIF.
#[tauri::command]
async fn gif_compose(
    _app: tauri::AppHandle,
    inputs: Vec<String>,
    output: String,
    opts: converters::gif::ComposeOptions,
) -> Result<converters::gif::GifResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        converters::gif::gif_compose(&inputs, &PathBuf::from(output), &opts)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_compose join error: {e}"))?
}

/// Optimize a GIF: reduce palette via `imagequant` and drop frames.
#[tauri::command]
async fn gif_optimize(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    opts: converters::gif::OptimizeOptions,
) -> Result<converters::gif::GifResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::gif_optimize(&PathBuf::from(input), &PathBuf::from(output), &opts)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_optimize join error: {e}"))?
}

/// Reverse a GIF (play frames backwards).
#[tauri::command]
async fn gif_reverse(
    _app: tauri::AppHandle,
    input: String,
    output: String,
) -> Result<converters::gif::GifResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::gif_reverse(&PathBuf::from(input), &PathBuf::from(output))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_reverse join error: {e}"))?
}

/// Change GIF playback speed.
#[tauri::command]
async fn gif_speed(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    factor: f32,
) -> Result<converters::gif::GifResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::gif_speed(&PathBuf::from(input), &PathBuf::from(output), factor)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_speed join error: {e}"))?
}

/// Crop a GIF by frame range `[start_frame, end_frame)`.
#[tauri::command]
async fn gif_crop(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    start_frame: usize,
    end_frame: usize,
) -> Result<converters::gif::GifResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::gif_crop(
            &PathBuf::from(input),
            &PathBuf::from(output),
            start_frame,
            end_frame,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_crop join error: {e}"))?
}

/// Add a text watermark to each frame of a GIF.
#[tauri::command]
async fn gif_watermark(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    text: String,
    position: String,
    opacity: f32,
) -> Result<converters::gif::GifResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::gif_watermark(
            &PathBuf::from(input),
            &PathBuf::from(output),
            &text,
            &position,
            opacity,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_watermark join error: {e}"))?
}

/// Convert a GIF to a video (MP4/WebM) via FFmpeg.
#[tauri::command]
async fn gif_to_video(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    format: String,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::gif_to_video(&PathBuf::from(input), &PathBuf::from(output), &format)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("gif_to_video join error: {e}"))?
}

/// Convert a video to a GIF via FFmpeg two-pass (palettegen + paletteuse).
#[tauri::command]
async fn video_to_gif(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    fps: u32,
    width: u32,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::gif::video_to_gif(&PathBuf::from(input), &PathBuf::from(output), fps, width)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("video_to_gif join error: {e}"))?
}

// ---------------------------------------------------------------------------
// QR code commands (Task 5.1)
// ---------------------------------------------------------------------------

/// Generate a QR code (PNG/SVG) and write it to `output`.
#[tauri::command]
async fn qr_generate(
    _app: tauri::AppHandle,
    opts: converters::qr::QrGenerateOptions,
    output: String,
) -> Result<converters::qr::QrResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::qr::generate_qr(&opts, &PathBuf::from(output))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("qr_generate join error: {e}"))?
}

/// Parse a QR code from an image file.
#[tauri::command]
async fn qr_parse(
    _app: tauri::AppHandle,
    input: String,
) -> Result<converters::qr::QrParseResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::qr::parse_qr(&PathBuf::from(input))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("qr_parse join error: {e}"))?
}

// ---------------------------------------------------------------------------
// Image compression commands (Task 5.2)
// ---------------------------------------------------------------------------

/// Compress a single image.
#[tauri::command]
async fn compress_image(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    opts: converters::compress::CompressOptions,
) -> Result<converters::compress::CompressResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::compress::compress_image(&PathBuf::from(input), &PathBuf::from(output), &opts)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("compress_image join error: {e}"))?
}

/// Batch-compress images in parallel. Progress events fire on
/// `convert://progress` per file.
#[tauri::command]
async fn compress_batch(
    app: tauri::AppHandle,
    inputs: Vec<String>,
    output_dir: String,
    opts: converters::compress::CompressOptions,
) -> Result<Vec<converters::compress::CompressResult>, String> {
    let app_for_progress = app.clone();
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        let inputs: Vec<PathBuf> = inputs.into_iter().map(PathBuf::from).collect();
        let progress = converters::make_progress_emitter(&app_for_progress);
        converters::compress::compress_batch(
            &inputs,
            &PathBuf::from(output_dir),
            &opts,
            |c, t, m| progress(c, t, m),
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("compress_batch join error: {e}"))?
}

// ---------------------------------------------------------------------------
// Thumbnail / subtitle / palette / base64 commands (Tasks 5.3–5.6)
// ---------------------------------------------------------------------------

/// Generate thumbnails from a video file via FFmpeg.
#[tauri::command]
async fn generate_thumbnails(
    _app: tauri::AppHandle,
    input: String,
    output_dir: String,
    opts: converters::thumbnail::ThumbnailOptions,
) -> Result<converters::thumbnail::ThumbnailResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::thumbnail::generate_thumbnails(
            &PathBuf::from(input),
            &PathBuf::from(output_dir),
            &opts,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("generate_thumbnails join error: {e}"))?
}

/// Convert a subtitle file between SRT/ASS/VTT.
#[tauri::command]
async fn convert_subtitle(
    _app: tauri::AppHandle,
    input: String,
    output: String,
    output_format: String,
) -> Result<converters::subtitle::SubtitleResult, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::subtitle::convert_subtitle(
            &PathBuf::from(input),
            &PathBuf::from(output),
            &output_format,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("convert_subtitle join error: {e}"))?
}

/// Extract dominant colors from an image (histogram-based).
#[tauri::command]
async fn extract_palette(
    _app: tauri::AppHandle,
    input: String,
    count: usize,
) -> Result<Vec<converters::palette::ColorInfo>, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::palette::extract_palette(&PathBuf::from(input), count)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("extract_palette join error: {e}"))?
}

/// Encode an image file to Base64 (data-url or raw).
#[tauri::command]
async fn image_to_base64(
    _app: tauri::AppHandle,
    input: String,
    opts: converters::base64::Base64Options,
) -> Result<converters::base64::Base64Result, String> {
    tokio::task::spawn_blocking(move || -> Result<_, String> {
        converters::base64::image_to_base64(&PathBuf::from(input), &opts)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("image_to_base64 join error: {e}"))?
}

// ---------------------------------------------------------------------------
// Netease Cloud Music API (player online playback) — Task 0.2
//
// These commands wrap `netease::*` async functions directly. reqwest is
// already async, so no `spawn_blocking` is needed.
// ---------------------------------------------------------------------------

/// Search Netease Cloud Music by keywords. `limit` defaults to 30 when `None`.
#[tauri::command]
async fn netease_search(
    keywords: String,
    limit: Option<u32>,
) -> Result<netease::SearchResponse, String> {
    netease::netease_search(keywords, limit.unwrap_or(30)).await
}

/// Resolve the playable URL for a single Netease song id.
#[tauri::command]
async fn netease_song_url(id: String) -> Result<netease::SongUrlResponse, String> {
    netease::netease_song_url(id).await
}

/// Fetch lyrics (lrc/tlyric/romalrc) for a Netease song id.
#[tauri::command]
async fn netease_lyric(id: String) -> Result<netease::LyricResponse, String> {
    netease::netease_lyric(id).await
}

/// Fetch detail (title/artist/album/duration/cover) for a Netease song id.
#[tauri::command]
async fn netease_song_detail(id: String) -> Result<netease::SongDetailResponse, String> {
    netease::netease_song_detail(id).await
}

// ---------------------------------------------------------------------------
// Generic file export (frontend-generated blobs)
// ---------------------------------------------------------------------------

/// Write raw bytes to a path the user picked in a save dialog.
///
/// Used by PDF→Word / Excel / PNG-zip exports, which are generated in the
/// webview. Going through a command avoids the fs-plugin scope rules that
/// would otherwise reject writes outside the app data directory.
#[tauri::command]
async fn write_file_bytes(path: String, bytes: Vec<u8>) -> Result<(), String> {
    std::fs::write(&path, &bytes).map_err(|e| format!("写入文件失败: {e}"))
}

/// Copy a file into an output directory, keeping its name.
///
/// Used by the workflow "文件保存" node. An empty `output_dir` means "keep the
/// original location", so the source path is returned untouched.
#[tauri::command]
async fn copy_file(source: String, output_dir: String) -> Result<String, String> {
    let src = PathBuf::from(&source);
    if output_dir.trim().is_empty() {
        return Ok(src.to_string_lossy().into_owned());
    }
    tokio::task::spawn_blocking(move || -> Result<String, String> {
        let name = src
            .file_name()
            .ok_or_else(|| "源文件路径无效".to_string())?;
        let dir = PathBuf::from(output_dir);
        std::fs::create_dir_all(&dir).map_err(|e| format!("创建输出目录失败: {e}"))?;
        let dest = dir.join(name);
        std::fs::copy(&src, &dest).map_err(|e| format!("复制文件失败: {e}"))?;
        Ok(dest.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("copy_file join error: {e}"))?
}

// ---------------------------------------------------------------------------
// Filesystem helpers (folder import, size enrichment, in-app previews)
// ---------------------------------------------------------------------------

/// Expand a mix of image files and folders (recursively) into a flat,
/// de-duplicated list of supported images with real sizes.
#[tauri::command]
async fn scan_image_files(
    paths: Vec<String>,
) -> Result<Vec<converters::scan::ScannedFile>, String> {
    tokio::task::spawn_blocking(move || {
        let inputs: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
        converters::scan::collect_image_files(&inputs)
    })
    .await
    .map_err(|e| format!("scan_image_files join error: {e}"))
}

/// Return the byte size for each path (0 / missing files yield 0).
#[tauri::command]
async fn stat_file_sizes(paths: Vec<String>) -> Result<Vec<u64>, String> {
    tokio::task::spawn_blocking(move || {
        paths
            .iter()
            .map(|p| std::fs::metadata(p).map(|m| m.len()).unwrap_or(0))
            .collect()
    })
    .await
    .map_err(|e| format!("stat_file_sizes join error: {e}"))
}

// ---------------------------------------------------------------------------
// App entrypoint
// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Stage B — launcher-style system integration:
        //   • clipboard-manager: read_text() used by the clipboard watcher
        //   • autostart: enable/disable launch-at-login (macOS LaunchAgent,
        //     Windows Run registry, Linux XDG autostart)
        //   • global-shortcut is registered lazily from `system::setup_global_shortcut`
        //     because it needs the shortcuts + handler bound at construction time.
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            // No Python sidecar anymore — native Rust converters live in
            // `converters::*` and are invoked directly from Tauri commands.

            // Stage B — wire launcher-style behavior. Each helper is best-effort:
            // we log failures but never abort startup, so a missing tray icon
            // (e.g. on a headless Linux CI) doesn't kill the whole app.
            let handle = app.handle().clone();

            if let Err(e) = system::setup_global_shortcut(&handle) {
                log::warn!("[system] global shortcut setup failed: {e}");
            }
            if let Err(e) = system::create_tray(&handle) {
                log::warn!("[system] tray setup failed: {e}");
            }

            // Shared clipboard history state — frontend reads via
            // `clipboard_history_list`, watcher pushes via `ClipboardHistory::push`.
            app.manage(system::ClipboardHistory::default());

            // Background thread that polls the clipboard every 500ms.
            system::start_clipboard_watcher(handle);

            Ok(())
        })
        .on_window_event(|window, event| {
            // Intercept the main window's close button → hide to tray instead
            // of exiting. The user can still quit via the tray menu or Cmd+Q.
            // This matches uTools/Raycast behavior where closing the launcher
            // keeps it warm in the background for instant re-summon.
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Window controls
            window_minimize,
            window_maximize,
            window_close,
            window_toggle_maximize,
            // FFmpeg bridge
            invoke_ffmpeg,
            set_ffmpeg_path,
            // Converters (Task 0.8)
            convert_image,
            convert_ncm,
            extract_mpkg,
            read_audio_metadata,
            write_audio_metadata,
            archive_compress,
            archive_extract,
            archive_list,
            pdf_merge,
            pdf_split,
            pdf_compress,
            pdf_images_to_pdf,
            pdf_to_images,
            // Frontend-generated exports (PDF→Word / Excel / PNG zip)
            write_file_bytes,
            // Workflow file output
            copy_file,
            // Filesystem helpers (folder import, size enrichment)
            scan_image_files,
            stat_file_sizes,
            // GIF studio (Task 4.2)
            gif_extract_frames,
            gif_compose,
            gif_optimize,
            gif_reverse,
            gif_speed,
            gif_crop,
            gif_watermark,
            gif_to_video,
            video_to_gif,
            // QR codes (Task 5.1)
            qr_generate,
            qr_parse,
            // Image compression (Task 5.2)
            compress_image,
            compress_batch,
            // Thumbnails (Task 5.3)
            generate_thumbnails,
            // Subtitles (Task 5.4)
            convert_subtitle,
            // Color palette (Task 5.5)
            extract_palette,
            // Image → Base64 (Task 5.6)
            image_to_base64,
            // Netease Cloud Music API (player online playback)
            netease_search,
            netease_song_url,
            netease_lyric,
            netease_song_detail,
            // Stage B — system integration (launcher behavior)
            system::toggle_main_window,
            system::clipboard_history_list,
            system::clipboard_history_clear,
            system::search_files,
            system::open_quick_search,
            system::hide_quick_search,
            system::set_autostart,
            system::is_autostart_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Paperkit tauri application");
}
