//! Audio metadata read/write via the `lofty` crate (MP3/FLAC/M4A/OGG/...).
//!
//! Provides a format-agnostic view of the common tag fields (title, artist,
//! album, album artist, genre, year, track, duration, cover art) plus the
//! underlying file format string. Cover art is exchanged as base64-encoded
//! bytes so it can cross the Tauri IPC boundary as JSON.
//!
//! Implements Task 0.5 of the Rust core converter migration.

use std::path::Path;

use anyhow::{Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use lofty::config::WriteOptions;
use lofty::file::{AudioFile, FileType, TaggedFileExt};
use lofty::picture::{MimeType, Picture, PictureType};
use lofty::tag::{Accessor, ItemKey, Tag};
use lofty::read_from_path;
use serde::{Deserialize, Serialize};

/// A format-agnostic snapshot of the common audio tag fields.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AudioMetadata {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub album_artist: Option<String>,
    pub genre: Option<String>,
    pub year: Option<u32>,
    pub track: Option<u32>,
    pub duration: Option<f64>,
    /// Base64-encoded cover image bytes (front cover).
    pub cover_b64: Option<String>,
    /// MIME type of the cover, e.g. `"image/jpeg"` or `"image/png"`.
    pub cover_mime: Option<String>,
    /// Detected file format: `"mp3"`, `"flac"`, `"m4a"`, `"ogg"`, ...
    pub format: Option<String>,
}

/// Map a lofty [`FileType`] to a short lowercase extension-style string.
fn file_type_to_string(ft: FileType) -> String {
    match ft {
        FileType::Mpeg => "mp3",
        FileType::Flac => "flac",
        FileType::Mp4 => "m4a",
        FileType::Vorbis => "ogg",
        FileType::Opus => "opus",
        FileType::Wav => "wav",
        FileType::Aac => "aac",
        FileType::Aiff => "aiff",
        FileType::Ape => "ape",
        FileType::Mpc => "mpc",
        FileType::WavPack => "wv",
        FileType::Speex => "spx",
        FileType::Custom(c) => c,
        // `FileType` is `#[non_exhaustive]`; a wildcard arm is required when
        // matching it from outside the lofty crate to handle future variants.
        _ => "unknown",
    }
    .to_string()
}

/// Map a [`MimeType`] to its HTTP-style string, or `None` if unknown.
fn mime_to_string(mime: Option<&MimeType>) -> Option<String> {
    mime.map(|m| m.as_str().to_string())
}

/// Detect a [`MimeType`] from raw image bytes (JPEG/PNG/GIF/BMP magic).
/// Falls back to `Unknown` for anything else — lofty will still store the
/// bytes.
fn detect_mime(bytes: &[u8]) -> MimeType {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        MimeType::Jpeg
    } else if bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        MimeType::Png
    } else if bytes.starts_with(&[b'G', b'I', b'F', 0x38, b'7', b'a']) {
        MimeType::Gif
    } else if bytes.starts_with(&[b'B', b'M']) {
        MimeType::Bmp
    } else {
        MimeType::Unknown("application/octet-stream".to_string())
    }
}

/// Parse a MIME-type string (e.g. `"image/jpeg"`) into a [`MimeType`].
fn parse_mime(s: &str) -> MimeType {
    MimeType::from_str(s)
}

/// Read audio metadata from `path`.
///
/// Returns a best-effort snapshot: missing fields stay `None` rather than
/// erroring. An error is only surfaced when the file cannot be parsed at
/// all (e.g. unrecognized format or read failure).
pub fn read_metadata(path: &Path) -> Result<AudioMetadata> {
    let tagged_file = read_from_path(path)
        .with_context(|| format!("failed to read audio file: {}", path.display()))?;

    let format = file_type_to_string(tagged_file.file_type());
    let duration = tagged_file.properties().duration().as_secs_f64();
    // Treat a zero duration as "unknown" so callers don't display 0.0s.
    let duration = if duration > 0.0 { Some(duration) } else { None };

    let mut meta = AudioMetadata {
        format: Some(format),
        duration,
        ..Default::default()
    };

    // `primary_tag` returns the format's primary tag type (ID3v2 for MP3,
    // VorbisComments for FLAC/OGG, Ilst for MP4). Fall back to the first
    // tag if no primary tag is present.
    let tag_opt = tagged_file
        .primary_tag()
        .or_else(|| tagged_file.first_tag());

    if let Some(tag) = tag_opt {
        meta.title = tag.title().map(|c| c.into_owned());
        meta.artist = tag.artist().map(|c| c.into_owned());
        meta.album = tag.album().map(|c| c.into_owned());
        meta.genre = tag.genre().map(|c| c.into_owned());
        meta.year = tag.year();
        meta.track = tag.track();
        // `album_artist` isn't on the `Accessor` trait — read it via the
        // generic `ItemKey::AlbumArtist`.
        meta.album_artist = tag
            .get_string(&ItemKey::AlbumArtist)
            .map(|s| s.to_string());

        if let Some(pic) = tag.pictures().first() {
            meta.cover_b64 = Some(BASE64.encode(pic.data()));
            meta.cover_mime = mime_to_string(pic.mime_type());
        }
    }

    Ok(meta)
}

/// Write audio metadata to `path`, updating the file in place.
///
/// Only fields that are `Some` are written; `None` fields are left
/// untouched in the existing tag. When `cover_b64` is `Some`, any existing
/// front-cover picture is replaced.
pub fn write_metadata(path: &Path, meta: &AudioMetadata) -> Result<()> {
    let mut tagged_file = read_from_path(path)
        .with_context(|| format!("failed to read audio file for writing: {}", path.display()))?;

    let tag_type = tagged_file.primary_tag_type();
    // Clone the existing primary tag (or the first tag) if present, else
    // create a fresh empty tag of the format's primary type.
    let mut tag = tagged_file
        .primary_tag()
        .or_else(|| tagged_file.first_tag())
        .cloned()
        .unwrap_or_else(|| Tag::new(tag_type));

    if let Some(title) = &meta.title {
        tag.set_title(title.clone());
    }
    if let Some(artist) = &meta.artist {
        tag.set_artist(artist.clone());
    }
    if let Some(album) = &meta.album {
        tag.set_album(album.clone());
    }
    if let Some(genre) = &meta.genre {
        tag.set_genre(genre.clone());
    }
    if let Some(year) = meta.year {
        tag.set_year(year);
    }
    if let Some(track) = meta.track {
        tag.set_track(track);
    }
    if let Some(album_artist) = &meta.album_artist {
        // `Accessor` has no `set_album_artist`; insert via ItemKey directly.
        tag.insert_text(ItemKey::AlbumArtist, album_artist.clone());
    }

    // Cover art: replace any existing front cover.
    if let Some(b64) = &meta.cover_b64 {
        match BASE64.decode(b64) {
            Ok(bytes) if !bytes.is_empty() => {
                let mime = meta
                    .cover_mime
                    .as_deref()
                    .map(parse_mime)
                    .unwrap_or_else(|| detect_mime(&bytes));
                let pic = Picture::new_unchecked(
                    PictureType::CoverFront,
                    Some(mime),
                    None,
                    bytes,
                );
                tag.remove_picture_type(PictureType::CoverFront);
                tag.push_picture(pic);
            }
            Ok(_) => {
                // Empty bytes — nothing to write.
            }
            Err(e) => {
                return Err(anyhow::anyhow!(
                    "invalid base64 in cover_b64: {e}"
                ))
                .with_context(|| format!("file: {}", path.display()));
            }
        }
    }

    tagged_file.insert_tag(tag);
    tagged_file
        .save_to_path(path, WriteOptions::default())
        .with_context(|| format!("failed to save audio metadata: {}", path.display()))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_type_mapping_covers_common_formats() {
        assert_eq!(file_type_to_string(FileType::Mpeg), "mp3");
        assert_eq!(file_type_to_string(FileType::Flac), "flac");
        assert_eq!(file_type_to_string(FileType::Mp4), "m4a");
        assert_eq!(file_type_to_string(FileType::Opus), "opus");
        assert_eq!(file_type_to_string(FileType::Wav), "wav");
        assert_eq!(file_type_to_string(FileType::Vorbis), "ogg");
    }

    #[test]
    fn mime_detection_recognizes_jpeg_and_png() {
        let jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];
        assert_eq!(detect_mime(&jpeg), MimeType::Jpeg);

        let png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        assert_eq!(detect_mime(&png), MimeType::Png);

        assert!(matches!(detect_mime(b"random"), MimeType::Unknown(_)));
    }

    #[test]
    fn parse_mime_round_trips_known_types() {
        assert_eq!(parse_mime("image/jpeg"), MimeType::Jpeg);
        assert_eq!(parse_mime("image/png"), MimeType::Png);
        assert_eq!(parse_mime("image/gif"), MimeType::Gif);
        assert!(matches!(parse_mime("image/webp"), MimeType::Unknown(_)));
    }

    #[test]
    fn mime_to_string_handles_none() {
        assert_eq!(mime_to_string(None), None);
        assert_eq!(
            mime_to_string(Some(&MimeType::Jpeg)),
            Some("image/jpeg".to_string())
        );
    }

    #[test]
    fn default_metadata_is_all_none() {
        let m = AudioMetadata::default();
        assert!(m.title.is_none());
        assert!(m.duration.is_none());
        assert!(m.cover_b64.is_none());
        assert!(m.format.is_none());
    }
}
