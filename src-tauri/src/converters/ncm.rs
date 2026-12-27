//! NCM file decryption (NetEase Cloud Music encrypted format).
//!
//! Ports the well-known ncmdump algorithm to pure Rust using the `aes` crate:
//! - AES-128-ECB decrypt of `core_key` (audio stream key) and `meta_key` (JSON
//!   metadata).
//! - RC4-variant S-box key stream for the audio payload.
//! - Magic-byte format detection (`fLaC` / `ID3` / `0xFF`).
//!
//! File format reference (all integers little-endian):
//! ```text
//! offset 0   : 8 bytes magic = "CTENCKED"
//! offset 8   : 2 bytes (gap)
//! offset 10  : 4 bytes LE = core_key_len
//! offset 14  : core_key_len bytes = AES-128-ECB(core_key_aes_key, core_key_data)
//!             After decryption: base64-decode, strip "neteasecloudmusic" (17 chars)
//!             → audio_stream_key (typically 256 bytes).
//! +2 bytes   : gap
//! +4 bytes LE: meta_key_len
//! +meta_key_len: AES-128-ECB(meta_key_aes_key, meta_key_data)
//!             After decryption: base64-decode, strip "163 key(Don't modify):" (22 chars)
//!             → JSON metadata string.
//! +4 bytes   : CRC32 (skipped)
//! +5 bytes   : marker (skipped)
//! +4 bytes LE: image_size
//! +image_size: album cover image (JPEG/PNG)
//! remaining  : encrypted audio stream
//! ```

use std::path::{Path, PathBuf};

use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, KeyInit};
use anyhow::{anyhow, bail, Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use ecb::Decryptor;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

/// AES-128 key for decrypting the core (audio stream) key blob.
/// Hex: `687A48524C6D776F3563525636487247` (16 bytes).
const CORE_KEY_AES: [u8; 16] = [
    0x68, 0x7A, 0x48, 0x52, 0x4C, 0x6D, 0x77, 0x6F, 0x35, 0x63, 0x52, 0x56, 0x36, 0x48, 0x72, 0x47,
];

/// AES-128 key for decrypting the metadata key blob.
/// Hex: `2331346DA570A1BD30D6F0AA39A0D568` (16 bytes).
const META_KEY_AES: [u8; 16] = [
    0x23, 0x31, 0x34, 0x6D, 0xA5, 0x70, 0xA1, 0xBD, 0x30, 0xD6, 0xF0, 0xAA, 0x39, 0xA0, 0xD5, 0x68,
];

/// Magic header at the start of every NCM file.
const NCM_MAGIC: &[u8; 8] = b"CTENCKED";

/// Prefix stripped from the decrypted+base64-decoded core key blob.
const CORE_KEY_PREFIX: &[u8] = b"neteasecloudmusic";

/// Prefix stripped from the decrypted+base64-decoded metadata key blob.
const META_KEY_PREFIX: &[u8] = b"163 key(Don't modify):";

type Aes128EcbDec = Decryptor<aes::Aes128>;

// ---------------------------------------------------------------------------
// Public API types
// ---------------------------------------------------------------------------

/// Options passed by the caller (frontend or batch caller).
#[derive(Debug, Clone, Deserialize)]
pub struct NcmOptions {
    /// Override the detected format ("mp3" | "flac"). `None` ⇒ auto-detect.
    pub output_format: Option<String>,
    /// Directory the decoded audio file is written to.
    pub output_dir: String,
}

/// Result of a successful NCM conversion.
#[derive(Debug, Clone, Serialize)]
pub struct NcmResult {
    pub input: String,
    pub output: String,
    /// "mp3" | "flac"
    pub format: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub has_cover: bool,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Detect audio container from the first few bytes of decrypted audio.
///
/// - `fLaC` → FLAC
/// - `ID3`  → MP3
/// - `0xFF` → MP3 (MPEG sync byte)
/// - fallback → MP3
fn detect_audio_format(bytes: &[u8]) -> &'static str {
    if bytes.len() >= 4 && &bytes[..4] == b"fLaC" {
        "flac"
    } else if bytes.len() >= 3 && &bytes[..3] == b"ID3" {
        "mp3"
    } else if !bytes.is_empty() && bytes[0] == 0xFF {
        "mp3"
    } else {
        "mp3"
    }
}

/// Replace characters that are illegal in file names on Windows / macOS / Linux
/// with `_`.
fn sanitize_filename(name: &str) -> String {
    name.chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect::<String>()
        .trim()
        .to_string()
}

/// If `path` already exists on disk, insert `_1`, `_2`, … before the extension
/// until a non-existent path is found.
fn dedupe_path(path: &Path) -> PathBuf {
    if !path.exists() {
        return path.to_path_buf();
    }
    let parent = path.parent().unwrap_or_else(|| Path::new(""));
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let ext = path.extension().map(|s| s.to_string_lossy().into_owned());

    for n in 1..u32::MAX {
        let candidate_name = match &ext {
            Some(ext) if !ext.is_empty() => format!("{stem}_{n}.{ext}"),
            _ => format!("{stem}_{n}"),
        };
        let candidate = parent.join(&candidate_name);
        if !candidate.exists() {
            return candidate;
        }
    }
    // Practically unreachable: u32::MAX candidates all taken.
    path.to_path_buf()
}

/// Build the RC4-variant key box from the audio stream key (NCM's modified
/// RC4 KSA). Returns a 256-entry permutation.
fn build_key_box(stream_key: &[u8]) -> [u8; 256] {
    let mut box_ = [0u8; 256];
    for i in 0..256 {
        box_[i] = i as u8;
    }
    let key_len = stream_key.len().max(1);
    let mut j: u16 = 0;
    for i in 0..256 {
        let ki = stream_key[i % key_len] as u16;
        j = (box_[i] as u16 + j + ki) & 0xff;
        box_.swap(i, j as usize);
    }
    box_
}

/// Decrypt the NCM audio payload in place using the supplied key box.
///
/// Uses the canonical ncmdump variant:
/// ```text
/// j = 0; k = 0
/// for i in 0..len:
///     j = (j + 1) & 0xff
///     k = (box[j] + k) & 0xff
///     out[i] = enc[i] ^ box[(box[j] + box[k]) & 0xff]
/// ```
fn decrypt_audio(encrypted: &[u8], box_: &[u8; 256]) -> Vec<u8> {
    let mut out = encrypted.to_vec();
    let mut j: usize = 0;
    let mut k: usize = 0;
    for byte in out.iter_mut() {
        j = (j + 1) & 0xff;
        k = (box_[j] as usize + k) & 0xff;
        let t = (box_[j] as usize + box_[k] as usize) & 0xff;
        *byte ^= box_[t];
    }
    out
}

/// AES-128-ECB-PKCS7 decrypt a blob using one of the fixed NCM keys.
fn aes_ecb_decrypt(key: &[u8; 16], ciphertext: &[u8]) -> Result<Vec<u8>> {
    let cipher = Aes128EcbDec::new_from_slice(key)
        .map_err(|e| anyhow!("AES key init failed: {e}"))?;
    cipher
        .decrypt_padded_vec_mut::<Pkcs7>(ciphertext)
        .map_err(|e| anyhow!("AES-ECB decrypt failed: {e}"))
}

/// Strip a fixed ASCII prefix from a byte slice. Returns the remainder.
fn strip_prefix<'a>(data: &'a [u8], prefix: &[u8]) -> Result<&'a [u8]> {
    if data.len() < prefix.len() {
        bail!(
            "expected {}-byte prefix, only got {} bytes",
            prefix.len(),
            data.len()
        );
    }
    if &data[..prefix.len()] != prefix {
        bail!("prefix mismatch");
    }
    Ok(&data[prefix.len()..])
}

/// Read a little-endian `u32` from a 4-byte slice.
fn read_u32_le(buf: &[u8]) -> Result<u32> {
    if buf.len() < 4 {
        bail!("expected 4 bytes, got {}", buf.len());
    }
    Ok(u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]))
}

// ---------------------------------------------------------------------------
// Metadata parsing
// ---------------------------------------------------------------------------

/// Subset of the NCM metadata JSON we care about. All fields optional — the
/// real blob contains many more keys we don't read.
#[derive(Debug, Default, Deserialize)]
struct NcmMetadata {
    #[serde(default)]
    format: Option<String>,
    #[serde(default, rename = "musicName")]
    music_name: Option<String>,
    #[serde(default)]
    artist: Option<Vec<NcmArtist>>,
    #[serde(default)]
    album: Option<NcmAlbum>,
}

#[derive(Debug, Default, Deserialize)]
struct NcmArtist {
    #[serde(default)]
    name: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct NcmAlbum {
    #[serde(default)]
    name: Option<String>,
}

impl NcmMetadata {
    fn first_artist_name(&self) -> Option<String> {
        self.artist
            .as_ref()
            .and_then(|a| a.first())
            .and_then(|a| a.name.clone())
            .filter(|s| !s.trim().is_empty())
    }

    fn album_name(&self) -> Option<String> {
        self.album
            .as_ref()
            .and_then(|a| a.name.clone())
            .filter(|s| !s.trim().is_empty())
    }
}

// ---------------------------------------------------------------------------
// Core conversion
// ---------------------------------------------------------------------------

/// Decode a single NCM file and write the decrypted audio to disk.
///
/// See the module docs for the file-format reference and the public API
/// signature in the spec.
pub fn convert_ncm(input: &Path, opts: &NcmOptions) -> Result<NcmResult> {
    let raw = std::fs::read(input)
        .with_context(|| format!("failed to read ncm file: {}", input.display()))?;

    let result = decode_ncm_bytes(&raw)
        .with_context(|| format!("failed to decode ncm: {}", input.display()))?;

    // Determine the output format. Explicit override wins, otherwise use the
    // format from the metadata blob if it's a recognised value, falling back
    // to magic-byte detection of the decrypted audio.
    let mut format = opts
        .output_format
        .as_deref()
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| s == "mp3" || s == "flac")
        .or_else(|| {
            result
                .metadata
                .format
                .as_deref()
                .map(|s| s.to_ascii_lowercase())
                .filter(|s| s == "mp3" || s == "flac")
        })
        .unwrap_or_else(|| detect_audio_format(&result.audio).to_string());

    // If the caller didn't pick an explicit format but the metadata format
    // disagrees with what the audio magic bytes actually say, trust the bytes.
    if opts.output_format.is_none() {
        let detected = detect_audio_format(&result.audio);
        if detected != format.as_str() {
            format = detected.to_string();
        }
    }

    // Build the output filename.
    let base_name = result
        .metadata
        .music_name
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            input
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_else(|| "output".to_string())
        });
    let sanitized = sanitize_filename(&base_name);
    let file_name = if sanitized.is_empty() {
        format!("output.{format}")
    } else {
        format!("{sanitized}.{format}")
    };

    let out_dir = Path::new(&opts.output_dir);
    std::fs::create_dir_all(out_dir)
        .with_context(|| format!("failed to create output dir: {}", out_dir.display()))?;
    let out_path = dedupe_path(&out_dir.join(&file_name));

    std::fs::write(&out_path, &result.audio)
        .with_context(|| format!("failed to write output: {}", out_path.display()))?;

    Ok(NcmResult {
        input: input.to_string_lossy().into_owned(),
        output: out_path.to_string_lossy().into_owned(),
        format,
        title: result.metadata.music_name.clone(),
        artist: result.metadata.first_artist_name(),
        album: result.metadata.album_name(),
        has_cover: result.has_cover,
    })
}

/// Internal decoded payload returned by [`decode_ncm_bytes`].
#[derive(Debug)]
struct DecodedNcm {
    audio: Vec<u8>,
    metadata: NcmMetadata,
    has_cover: bool,
}

/// Pure in-memory decoder — does no filesystem I/O. Used by [`convert_ncm`]
/// and the unit tests.
fn decode_ncm_bytes(raw: &[u8]) -> Result<DecodedNcm> {
    if raw.len() < 14 {
        bail!("file too small to be a valid ncm ({} bytes)", raw.len());
    }
    if &raw[..8] != NCM_MAGIC {
        bail!(
            "magic mismatch: expected {:?}, got {:?}",
            &NCM_MAGIC[..],
            &raw[..8]
        );
    }

    let mut pos = 8usize;

    // Gap (2 bytes) before core key length.
    pos = pos
        .checked_add(2)
        .ok_or_else(|| anyhow!("offset overflow (core gap)"))?;

    let core_key_len = read_u32_le(&raw[pos..pos + 4])? as usize;
    pos = pos
        .checked_add(4)
        .ok_or_else(|| anyhow!("offset overflow (core_key_len)"))?;
    if pos + core_key_len > raw.len() {
        bail!("truncated core key block");
    }
    let core_key_data = &raw[pos..pos + core_key_len];
    pos += core_key_len;

    // 1. AES-128-ECB decrypt the core key.
    let core_decrypted = aes_ecb_decrypt(&CORE_KEY_AES, core_key_data)?;
    // 2. Base64-decode.
    let core_b64_decoded = BASE64_STANDARD
        .decode(&core_decrypted)
        .map_err(|e| anyhow!("core key base64 decode failed: {e}"))?;
    // 3. Strip "neteasecloudmusic" prefix → stream key.
    let stream_key = strip_prefix(&core_b64_decoded, CORE_KEY_PREFIX)?.to_vec();
    if stream_key.is_empty() {
        bail!("empty stream key after stripping prefix");
    }

    // Gap (2 bytes) before meta key length.
    pos = pos
        .checked_add(2)
        .ok_or_else(|| anyhow!("offset overflow (meta gap)"))?;
    if pos + 4 > raw.len() {
        bail!("truncated meta key length");
    }
    let meta_key_len = read_u32_le(&raw[pos..pos + 4])? as usize;
    pos = pos
        .checked_add(4)
        .ok_or_else(|| anyhow!("offset overflow (meta_key_len)"))?;
    if pos + meta_key_len > raw.len() {
        bail!("truncated meta key block");
    }
    let meta_key_data = &raw[pos..pos + meta_key_len];
    pos += meta_key_len;

    // 4. AES-128-ECB decrypt the metadata key.
    let meta_decrypted = aes_ecb_decrypt(&META_KEY_AES, meta_key_data)?;
    // 5. Base64-decode.
    let meta_b64_decoded = BASE64_STANDARD
        .decode(&meta_decrypted)
        .map_err(|e| anyhow!("meta key base64 decode failed: {e}"))?;
    // 6. Strip "163 key(Don't modify):" prefix → JSON metadata string.
    let meta_json_bytes = strip_prefix(&meta_b64_decoded, META_KEY_PREFIX)?;
    let metadata: NcmMetadata = serde_json::from_slice(meta_json_bytes)
        .map_err(|e| anyhow!("metadata json parse failed: {e}"))?;

    // 7. Skip CRC32 (4 bytes) + 5-byte marker.
    pos = pos
        .checked_add(4 + 5)
        .ok_or_else(|| anyhow!("offset overflow (crc+marker)"))?;
    if pos + 4 > raw.len() {
        bail!("truncated image size field");
    }
    let image_size = read_u32_le(&raw[pos..pos + 4])? as usize;
    pos = pos
        .checked_add(4)
        .ok_or_else(|| anyhow!("offset overflow (image_size)"))?;
    let has_cover = image_size > 0;
    if pos + image_size > raw.len() {
        bail!("truncated image block (declared {image_size} bytes)");
    }
    pos += image_size;

    // 8. Remaining bytes = encrypted audio stream.
    let encrypted_audio = &raw[pos..];
    if encrypted_audio.is_empty() {
        bail!("no audio payload after image block");
    }

    // 9. RC4-variant S-box decryption.
    let key_box = build_key_box(&stream_key);
    let audio = decrypt_audio(encrypted_audio, &key_box);

    Ok(DecodedNcm {
        audio,
        metadata,
        has_cover,
    })
}

/// Batch wrapper around [`convert_ncm`] — processes inputs in parallel via
/// `rayon::par_iter`. `on_progress(current, total, message)` is called from
/// each task as it completes (the count is monotonic but the order matches
/// the input order due to `par_iter`'s stable collection semantics).
pub fn convert_ncm_batch(
    inputs: &[std::path::PathBuf],
    opts: &NcmOptions,
    on_progress: impl Fn(usize, usize, &str) + Send + Sync,
) -> Result<Vec<NcmResult>> {
    if inputs.is_empty() {
        return Ok(Vec::new());
    }
    let total = inputs.len();
    let opts = opts.clone();
    let counter = std::sync::atomic::AtomicUsize::new(0);

    let results: Vec<Result<NcmResult>> = inputs
        .par_iter()
        .map(|input| {
            let res = convert_ncm(input, &opts);
            let done = counter.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
            let msg = match &res {
                Ok(r) => format!("{} → {}", input.display(), r.output),
                Err(e) => format!("{}: {e}", input.display()),
            };
            on_progress(done, total, &msg);
            res
        })
        .collect();

    let mut ok = Vec::with_capacity(results.len());
    let mut first_err: Option<anyhow::Error> = None;
    for r in results {
        match r {
            Ok(r) => ok.push(r),
            Err(e) if first_err.is_none() => first_err = Some(e),
            Err(_) => {}
        }
    }
    if let Some(e) = first_err {
        if ok.is_empty() {
            return Err(e);
        }
        // Partial success: log the first error and return the successful ones.
        log::warn!("ncm batch had errors (first: {e}); returning {} successes", ok.len());
    }
    Ok(ok)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    /// Round-trip: build a fake NCM file in memory, decode it, and check we
    /// recover the expected audio + metadata.
    #[test]
    fn build_and_decode_roundtrip() {
        // --- Build the plaintext audio stream key (256 bytes, anything works).
        let stream_key_plain: Vec<u8> = (0u8..=255).cycle().take(256).collect();
        let mut core_blob = CORE_KEY_PREFIX.to_vec();
        core_blob.extend_from_slice(&stream_key_plain);
        let core_b64 = BASE64_STANDARD.encode(&core_blob);

        // AES-128-ECB encrypt the base64 bytes with the real CORE_KEY_AES.
        let core_cipher = build_aes_ciphertext(&CORE_KEY_AES, core_b64.as_bytes());

        // --- Build the metadata JSON blob.
        let metadata_json = serde_json::json!({
            "format": "flac",
            "musicName": "Test Song",
            "artist": [{"name": "Test Artist"}],
            "album": {"name": "Test Album"},
        })
        .to_string();
        let mut meta_blob = META_KEY_PREFIX.to_vec();
        meta_blob.extend_from_slice(metadata_json.as_bytes());
        let meta_b64 = BASE64_STANDARD.encode(&meta_blob);
        let meta_cipher = build_aes_ciphertext(&META_KEY_AES, meta_b64.as_bytes());

        // --- Build a tiny fake "audio" payload, then encrypt it with the
        // RC4-variant so decode will recover the plaintext.
        let plaintext_audio = b"fLaC\x00\x00\x00\x22 hello ncm test payload";
        let key_box = build_key_box(&stream_key_plain);
        // Replicate decrypt_audio to produce the encrypted form (XOR is symmetric
        // for a fixed key box, but ncmdump's PRGA is stateful — so we re-run the
        // same loop on the plaintext to get the ciphertext).
        let encrypted_audio: Vec<u8> = {
            let mut out = plaintext_audio.to_vec();
            let mut j: usize = 0;
            let mut k: usize = 0;
            for byte in out.iter_mut() {
                j = (j + 1) & 0xff;
                k = (key_box[j] as usize + k) & 0xff;
                let t = (key_box[j] as usize + key_box[k] as usize) & 0xff;
                *byte ^= key_box[t];
            }
            out
        };
        // Sanity: re-decrypting the encrypted form gives back the plaintext.
        assert_eq!(&decrypt_audio(&encrypted_audio, &key_box)[..], plaintext_audio);

        // --- Pack a fake cover image (just bytes).
        let cover = b"FAKECOVER";

        // --- Assemble the full NCM file.
        let mut ncm = Vec::new();
        ncm.extend_from_slice(NCM_MAGIC);
        ncm.extend_from_slice(&[0u8, 0u8]); // 2-byte gap
        ncm.extend_from_slice(&(core_cipher.len() as u32).to_le_bytes());
        ncm.extend_from_slice(&core_cipher);
        ncm.extend_from_slice(&[0u8, 0u8]); // 2-byte gap
        ncm.extend_from_slice(&(meta_cipher.len() as u32).to_le_bytes());
        ncm.extend_from_slice(&meta_cipher);
        ncm.extend_from_slice(&[0u8; 4]); // CRC32 (skipped)
        ncm.extend_from_slice(&[0u8; 5]); // marker (skipped)
        ncm.extend_from_slice(&(cover.len() as u32).to_le_bytes());
        ncm.extend_from_slice(cover);
        ncm.extend_from_slice(&encrypted_audio);

        // --- Decode and verify.
        let decoded = decode_ncm_bytes(&ncm).expect("decode should succeed");
        assert_eq!(&decoded.audio[..], plaintext_audio);
        assert!(decoded.has_cover);
        assert_eq!(decoded.metadata.format.as_deref(), Some("flac"));
        assert_eq!(decoded.metadata.music_name.as_deref(), Some("Test Song"));
        assert_eq!(decoded.metadata.first_artist_name().as_deref(), Some("Test Artist"));
        assert_eq!(decoded.metadata.album_name().as_deref(), Some("Test Album"));
    }

    #[test]
    fn rejects_bad_magic() {
        let bad = b"NOTENCKED\x00\x00\x00\x00\x00\x00";
        let err = decode_ncm_bytes(bad).unwrap_err();
        assert!(format!("{err}").contains("magic"), "err = {err}");
    }

    #[test]
    fn detect_format_magic_bytes() {
        assert_eq!(detect_audio_format(b"fLaCxxxx"), "flac");
        assert_eq!(detect_audio_format(b"ID3 tail"), "mp3");
        assert_eq!(detect_audio_format(b"\xff\xfb data"), "mp3");
        assert_eq!(detect_audio_format(b"random"), "mp3");
        assert_eq!(detect_audio_format(b""), "mp3");
    }

    #[test]
    fn sanitize_replaces_illegal_chars() {
        let s = sanitize_filename("hello/world:*.txt");
        assert_eq!(s, "hello_world__.txt");
        // Whitespace trimmed.
        assert_eq!(sanitize_filename("  trim me  "), "trim me");
    }

    #[test]
    fn dedupe_appends_suffix() {
        let dir = tempdir();
        let p = dir.join("song.mp3");
        std::fs::write(&p, b"x").unwrap();
        let p1 = dedupe_path(&p);
        assert_eq!(p1.file_name().unwrap().to_string_lossy(), "song_1.mp3");
        std::fs::write(&p1, b"x").unwrap();
        let p2 = dedupe_path(&p);
        assert_eq!(p2.file_name().unwrap().to_string_lossy(), "song_2.mp3");
        // Non-existent path returned as-is.
        let fresh = dir.join("fresh.mp3");
        assert_eq!(dedupe_path(&fresh), fresh);
    }

    #[test]
    fn key_box_is_permutation() {
        let key: Vec<u8> = (0u8..=255).collect();
        let kb = build_key_box(&key);
        let mut seen = [false; 256];
        for &v in &kb {
            assert!(!seen[v as usize], "duplicate byte {}", v);
            seen[v as usize] = true;
        }
    }

    #[test]
    fn batch_parallel_runs() {
        let dir = tempdir();
        let opts = NcmOptions {
            output_format: None,
            output_dir: dir.to_string_lossy().into_owned(),
        };

        let mut inputs = Vec::new();
        for i in 0..3 {
            let ncm = build_fake_ncm(&format!("song{i}"));
            let path = dir.join(format!("in{i}.ncm"));
            std::fs::write(&path, &ncm).unwrap();
            inputs.push(path);
        }

        let counter = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let c2 = counter.clone();
        let results = convert_ncm_batch(&inputs, &opts, move |_cur, _tot, _msg| {
            c2.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        })
        .expect("batch should succeed");

        assert_eq!(results.len(), 3);
        assert_eq!(counter.load(std::sync::atomic::Ordering::Relaxed), 3);
        for r in &results {
            assert!(r.has_cover);
            assert_eq!(r.format, "flac");
            assert!(r.output.ends_with(".flac"));
        }
    }

    // ---- helpers used by tests ----

    fn build_aes_ciphertext(key: &[u8; 16], plaintext: &[u8]) -> Vec<u8> {
        use aes::cipher::{block_padding::Pkcs7, BlockEncryptMut};
        let cipher = ecb::Encryptor::<aes::Aes128>::new_from_slice(key).unwrap();
        cipher.encrypt_padded_vec_mut::<Pkcs7>(plaintext)
    }

    /// Reuse the round-trip builder to fabricate a complete NCM blob for the
    /// batch test.
    fn build_fake_ncm(title: &str) -> Vec<u8> {
        let stream_key_plain: Vec<u8> = (0u8..=255).cycle().take(256).collect();
        let mut core_blob = CORE_KEY_PREFIX.to_vec();
        core_blob.extend_from_slice(&stream_key_plain);
        let core_b64 = BASE64_STANDARD.encode(&core_blob);
        let core_cipher = build_aes_ciphertext(&CORE_KEY_AES, core_b64.as_bytes());

        let metadata_json = serde_json::json!({
            "format": "flac",
            "musicName": title,
            "artist": [{"name": "Artist"}],
            "album": {"name": "Album"},
        })
        .to_string();
        let mut meta_blob = META_KEY_PREFIX.to_vec();
        meta_blob.extend_from_slice(metadata_json.as_bytes());
        let meta_b64 = BASE64_STANDARD.encode(&meta_blob);
        let meta_cipher = build_aes_ciphertext(&META_KEY_AES, meta_b64.as_bytes());

        let plaintext_audio = b"fLaCpayloadbytes";
        let key_box = build_key_box(&stream_key_plain);
        let encrypted_audio: Vec<u8> = {
            let mut out = plaintext_audio.to_vec();
            let mut j = 0usize;
            let mut k = 0usize;
            for byte in out.iter_mut() {
                j = (j + 1) & 0xff;
                k = (key_box[j] as usize + k) & 0xff;
                let t = (key_box[j] as usize + key_box[k] as usize) & 0xff;
                *byte ^= key_box[t];
            }
            out
        };

        let cover: &[u8] = b"COVER";

        let mut ncm = Vec::new();
        ncm.extend_from_slice(NCM_MAGIC);
        ncm.extend_from_slice(&[0u8, 0u8]);
        ncm.extend_from_slice(&(core_cipher.len() as u32).to_le_bytes());
        ncm.extend_from_slice(&core_cipher);
        ncm.extend_from_slice(&[0u8, 0u8]);
        ncm.extend_from_slice(&(meta_cipher.len() as u32).to_le_bytes());
        ncm.extend_from_slice(&meta_cipher);
        ncm.extend_from_slice(&[0u8; 4]);
        ncm.extend_from_slice(&[0u8; 5]);
        ncm.extend_from_slice(&(cover.len() as u32).to_le_bytes());
        ncm.extend_from_slice(cover);
        ncm.extend_from_slice(&encrypted_audio);
        ncm
    }

    /// Minimal tempdir helper — avoids pulling in the `tempfile` dev-dep just
    /// for these tests.
    fn tempdir() -> PathBuf {
        let mut p = std::env::temp_dir();
        let id = uuid::Uuid::new_v4().to_string();
        p.push(format!("mediaforge-ncm-test-{id}"));
        std::fs::create_dir_all(&p).unwrap();
        p
    }
}
