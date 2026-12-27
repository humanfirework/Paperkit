//! NCM file decryption (NetEase Cloud Music encrypted format).
//!
//! Ports the well-known ncmdump algorithm to pure Rust using the `aes` crate:
//! - AES-128-ECB decrypt of `core_key` (audio stream key) and `meta_key` (JSON
//!   metadata), after XOR de-obfuscation (`0x64` / `0x63`).
//! - NCM's modified RC4-variant S-box key stream for the audio payload.
//! - Magic-byte format detection (`fLaC` / `ID3` / `0xFF`).
//!
//! File format reference (all integers little-endian):
//! ```text
//! offset 0   : 8 bytes magic = "CTENFDAM"
//! offset 8   : 2 bytes gap
//! offset 10  : 4 bytes LE = core_key_len
//! offset 14  : core_key_len bytes = XOR(0x64, AES-128-ECB(core_key_aes_key, core_key_data))
//!             After XOR + decrypt: ASCII "neteasecloudmusic" (17 bytes) followed by
//!             the raw audio_stream_key bytes.
//! +0 bytes   : (no gap) 4 bytes LE = meta_key_len
//! +meta_key_len: metadata block. XOR(0x63) yields ASCII "163 key(Don't modify):" (22 bytes)
//!             + base64(AES-128-ECB(meta_key_aes_key, "music:" + JSON metadata)).
//! +4 bytes   : CRC32 (skipped)
//! +5 bytes   : gap (skipped)
//! +4 bytes LE: cover image size
//! +image_size: album cover image (JPEG/PNG)
//! remaining  : RC4-variant encrypted audio stream (source MP3 / FLAC, bit-exact)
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
/// ASCII: `hzHRAmso5kInbaxW` (hex 687A4852416D736F356B496E62617857).
const CORE_KEY_AES: [u8; 16] = [
    0x68, 0x7A, 0x48, 0x52, 0x41, 0x6D, 0x73, 0x6F, 0x35, 0x6B, 0x49, 0x6E, 0x62, 0x61, 0x78, 0x57,
];

/// AES-128 key for decrypting the metadata blob.
/// ASCII: `#14ljk_!\]&0U<'(`
/// (hex 2331346C6A6B5F215C5D2630553C2728).
const META_KEY_AES: [u8; 16] = [
    0x23, 0x31, 0x34, 0x6C, 0x6A, 0x6B, 0x5F, 0x21, 0x5C, 0x5D, 0x26, 0x30, 0x55, 0x3C, 0x27, 0x28,
];

/// Magic header at the start of every NCM file.
const NCM_MAGIC: &[u8; 8] = b"CTENFDAM";

/// XOR mask applied to the encrypted core key bytes before AES decryption.
const CORE_KEY_XOR: u8 = 0x64;

/// XOR mask applied to the metadata block before stripping the prefix.
const META_KEY_XOR: u8 = 0x63;

/// Prefix stripped from the AES-decrypted core key blob.
const CORE_KEY_PREFIX: &[u8] = b"neteasecloudmusic";

/// ASCII prefix found at the start of the XOR-decoded metadata block.
const META_KEY_PREFIX: &[u8] = b"163 key(Don't modify):";

/// Prefix stripped from the AES-decrypted metadata plaintext.
const META_JSON_PREFIX: &[u8] = b"music:";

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
    for (i, slot) in box_.iter_mut().enumerate() {
        *slot = i as u8;
    }
    let key_len = stream_key.len().max(1);
    let mut c: usize = 0;
    let mut last_byte: usize = 0;
    let mut key_offset: usize = 0;
    for i in 0..256 {
        let swap = box_[i];
        c = (swap as usize + last_byte + stream_key[key_offset] as usize) & 0xff;
        key_offset += 1;
        if key_offset >= key_len {
            key_offset = 0;
        }
        box_[i] = box_[c];
        box_[c] = swap;
        last_byte = c;
    }
    box_
}

/// Decrypt the NCM audio payload in place using the supplied key box.
///
/// NCM's modified RC4 variant has NO persistent PRGA state between bytes: the
/// PRGA index is derived from the byte position (`j = (i + 1) & 0xff`), so
/// the same formula works on the whole buffer and on 0x8000-byte chunks.
/// ```text
/// for i in 0..len:
///     j = (i + 1) & 0xff
///     out[i] = enc[i] ^ box[(box[j] + box[(box[j] + j) & 0xff]) & 0xff]
/// ```
fn decrypt_audio(encrypted: &[u8], box_: &[u8; 256]) -> Vec<u8> {
    let mut out = encrypted.to_vec();
    for (i, byte) in out.iter_mut().enumerate() {
        let j = (i + 1) & 0xff;
        let k = (box_[j] as usize + j) & 0xff;
        let idx = (box_[j] as usize + box_[k] as usize) & 0xff;
        *byte ^= box_[idx];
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
///
/// Real-world shapes (from NetEase NCM files):
/// ```json
/// { "format": "mp3", "musicName": "春擬き",
///   "artist": [["やなぎなぎ", "18303"]], "album": "Follow My Tracks" }
/// ```
/// Older/alternative variants use `artist: [{"name": "..."}]` and
/// `album: {"name": "..."}`; DJ programs wrap a `mainMusic` object plus
/// `programName`.
#[derive(Debug, Default, Deserialize)]
struct NcmMetadata {
    #[serde(default)]
    format: Option<String>,
    #[serde(default, rename = "musicName")]
    music_name: Option<String>,
    #[serde(default, rename = "programName")]
    program_name: Option<String>,
    #[serde(default, deserialize_with = "deserialize_artists")]
    artist: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_album")]
    album: Option<String>,
    #[serde(default, rename = "mainMusic")]
    main_music: Option<Box<NcmMetadata>>,
}

/// Accept `["A", "B"]`, `[["A", 123], ...]`, or `[{"name": "A"}, ...]`.
fn deserialize_artists<'de, D>(deserializer: D) -> Result<Vec<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let Some(items) = value.as_array() else {
        return Ok(Vec::new());
    };
    let mut out = Vec::new();
    for item in items {
        let name = match item {
            serde_json::Value::String(s) => Some(s.clone()),
            serde_json::Value::Array(parts) => parts
                .first()
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            serde_json::Value::Object(obj) => obj
                .get("name")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            _ => None,
        };
        if let Some(name) = name {
            if !name.trim().is_empty() {
                out.push(name);
            }
        }
    }
    Ok(out)
}

/// Accept a plain string (the modern shape) or `{"name": "..."}`.
fn deserialize_album<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    let Some(value) = value else {
        return Ok(None);
    };
    let name = match &value {
        serde_json::Value::String(s) => Some(s.clone()),
        serde_json::Value::Object(obj) => obj
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        _ => None,
    };
    Ok(name.filter(|s| !s.trim().is_empty()))
}

impl NcmMetadata {
    fn title(&self) -> Option<String> {
        self.music_name
            .clone()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| self.program_name.clone().filter(|s| !s.trim().is_empty()))
            .or_else(|| self.main_music.as_ref().and_then(|m| m.title()))
    }

    fn artist_display(&self) -> Option<String> {
        if !self.artist.is_empty() {
            return Some(self.artist.join(" / "));
        }
        self.main_music.as_ref().and_then(|m| m.artist_display())
    }

    fn album_name(&self) -> Option<String> {
        self.album
            .clone()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| self.main_music.as_ref().and_then(|m| m.album_name()))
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

    // NCM never transcodes audio — it carries the original MP3 or FLAC stream
    // bit-exactly. Always trust the decrypted payload's magic bytes for the
    // output extension so we never write FLAC bytes into a `.mp3` file (or
    // vice-versa) when the caller's format hint disagrees. `opts.output_format`
    // is kept for API compatibility but cannot override the real container.
    let format = detect_audio_format(&result.audio).to_string();

    // Build the output filename from the embedded title, falling back to the
    // original .ncm file stem.
    let base_name = result
        .metadata
        .title()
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
        title: result.metadata.title(),
        artist: result.metadata.artist_display(),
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

/// Read a little-endian u32 at `*pos`, advancing the cursor by 4.
fn read_u32_at(raw: &[u8], pos: &mut usize, what: &str) -> Result<u32> {
    if *pos + 4 > raw.len() {
        bail!(
            "truncated {what} (need 4 bytes at offset {}, file is {} bytes)",
            *pos,
            raw.len()
        );
    }
    let value = read_u32_le(&raw[*pos..*pos + 4])?;
    *pos += 4;
    Ok(value)
}

/// Take `len` bytes at `*pos`, advancing the cursor; bounds-checked.
fn take<'a>(raw: &'a [u8], pos: &mut usize, len: usize, what: &str) -> Result<&'a [u8]> {
    let end = pos
        .checked_add(len)
        .ok_or_else(|| anyhow!("offset overflow while reading {what}"))?;
    if end > raw.len() {
        bail!(
            "truncated {what} block (need {len} bytes at offset {}, file is {} bytes)",
            *pos,
            raw.len()
        );
    }
    let slice = &raw[*pos..end];
    *pos = end;
    Ok(slice)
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
    let _gap = take(raw, &mut pos, 2, "header gap")?;

    let core_key_len = read_u32_at(raw, &mut pos, "core key length")? as usize;
    if core_key_len == 0 || core_key_len > 4096 {
        bail!("invalid core key length: {core_key_len}");
    }
    let core_key_data = take(raw, &mut pos, core_key_len, "core key")?;

    // 1. XOR 0x64 de-obfuscation.
    // 2. AES-128-ECB decrypt (PKCS7).
    // 3. Strip "neteasecloudmusic" → raw RC4 stream key bytes (NOT base64).
    let mut core_xored = core_key_data.to_vec();
    for byte in &mut core_xored {
        *byte ^= CORE_KEY_XOR;
    }
    let core_decrypted = aes_ecb_decrypt(&CORE_KEY_AES, &core_xored)?;
    let stream_key = strip_prefix(&core_decrypted, CORE_KEY_PREFIX)?.to_vec();
    if stream_key.is_empty() {
        bail!("empty stream key after stripping prefix");
    }

    // Metadata block follows immediately — there is NO gap here in real NCM
    // files (verified against real NetEase downloads).
    let meta_key_len = read_u32_at(raw, &mut pos, "metadata length")? as usize;
    if meta_key_len == 0 || meta_key_len > 4 * 1024 * 1024 {
        bail!("invalid metadata length: {meta_key_len}");
    }
    let meta_data = take(raw, &mut pos, meta_key_len, "metadata")?;

    // 4. XOR 0x63 → ASCII "163 key(Don't modify):" + base64 ciphertext.
    let mut meta_xored = meta_data.to_vec();
    for byte in &mut meta_xored {
        *byte ^= META_KEY_XOR;
    }
    let meta_b64 = strip_prefix(&meta_xored, META_KEY_PREFIX)?;
    // 5. Base64 decode → AES-128-ECB decrypt → "music:" + JSON.
    let meta_cipher = BASE64_STANDARD
        .decode(meta_b64)
        .map_err(|e| anyhow!("metadata base64 decode failed: {e}"))?;
    let meta_decrypted = aes_ecb_decrypt(&META_KEY_AES, &meta_cipher)?;
    let meta_json_bytes: &[u8] = if meta_decrypted.starts_with(META_JSON_PREFIX) {
        &meta_decrypted[META_JSON_PREFIX.len()..]
    } else {
        &meta_decrypted[..]
    };
    // Metadata is optional context — a malformed JSON blob must not block the
    // audio decryption itself. Log and fall back to an empty metadata object.
    let metadata: NcmMetadata = match serde_json::from_slice(meta_json_bytes) {
        Ok(m) => m,
        Err(e) => {
            log::warn!("[ncm] metadata json parse failed (continuing without tags): {e}");
            NcmMetadata::default()
        }
    };

    // 6. Skip CRC32 (4 bytes) + 5-byte gap.
    let _crc = read_u32_at(raw, &mut pos, "crc32")?;
    let _gap2 = take(raw, &mut pos, 5, "footer gap")?;

    let image_size = read_u32_at(raw, &mut pos, "cover size")? as usize;
    let _cover = take(raw, &mut pos, image_size, "cover image")?;
    let has_cover = image_size > 0;

    // 7. Remaining bytes = encrypted audio stream.
    let encrypted_audio = &raw[pos..];
    if encrypted_audio.is_empty() {
        bail!("no audio payload after cover image");
    }

    // 8. NCM RC4-variant decryption.
    let key_box = build_key_box(&stream_key);
    let audio = decrypt_audio(encrypted_audio, &key_box);

    // Sanity-check: the decrypted payload should look like a known audio
    // container. If not, the file is corrupt / unsupported — tell the user
    // instead of silently writing garbage.
    let looks_valid = audio.starts_with(b"fLaC")
        || audio.starts_with(b"ID3")
        || audio.first().map(|b| *b == 0xFF).unwrap_or(false);
    if !looks_valid {
        bail!(
            "decrypted audio has unexpected header {:02X?} (file may be corrupt or use an unsupported NCM variant)",
            &audio[..audio.len().min(4)]
        );
    }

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

    /// Compact fixture generated by an independent JS implementation of the
    /// canonical ncmdump algorithm (same algorithm verified against a real
    /// NetEase download). Guards against Rust-side self-consistent bugs.
    const FIXTURE_B64: &str = "Q1RFTkZEQU0BYUAAAAAsztXraer7FFUNRb9h3RcdJ5FtFdl+9TLjE9+mt5hgGJtB7RJhtjP7uQZNKT91vDuLAgjid8TWzvJne6+FtoyIrgAAAFJVUEMIBhpLJwwNRBdDDgwHCgUaSlkAJgQXEisbFBMHMSgAISAxMyEPMwgSVwsVBjIRJDpXNSIAUgQBLSkmIioACzALNFYvABMtJVYtLBdXKDEQDyY2DlEkMzkuNysUCBErAA0SBQslEiECWlYRJy9MCzYSAC9WDjoHMxcTUDEQVg9XDClaKFo0J1YoCgcbVwAtAipILysxBi0TJlUVKTkNMhEnFyFMMhVbGSJeXt6tvu8BAAAAAAgAAACJUE5HDQoaCjs0Yjjhqno+1eM8pLSY/9yShgkgUPHh7iStcZ/tz98=";

    #[test]
    fn decodes_canonical_fixture() {
        let raw = BASE64_STANDARD.decode(FIXTURE_B64).expect("fixture base64");
        let decoded = decode_ncm_bytes(&raw).expect("fixture should decode");
        assert!(
            decoded.audio.starts_with(b"ID3"),
            "decrypted audio should start with ID3"
        );
        assert!(decoded.audio.ends_with(b"FIXTURE-AUDIO-PAYLOAD"));
        assert!(decoded.has_cover);
        assert_eq!(decoded.metadata.title().as_deref(), Some("Fixture Song"));
        assert_eq!(
            decoded.metadata.artist_display().as_deref(),
            Some("Fixture Artist")
        );
        assert_eq!(decoded.metadata.album_name().as_deref(), Some("Fixture Album"));
        assert_eq!(detect_audio_format(&decoded.audio), "mp3");
    }

    #[test]
    fn roundtrip_fake_flac_ncm() {
        let plaintext_audio = b"fLaC\x00\x00\x00\x22 hello ncm test payload";
        let ncm = build_fake_ncm("flac", "Test Song", plaintext_audio);
        let decoded = decode_ncm_bytes(&ncm).expect("decode should succeed");
        assert_eq!(&decoded.audio[..], plaintext_audio);
        assert!(decoded.has_cover);
        assert_eq!(decoded.metadata.title().as_deref(), Some("Test Song"));
        assert_eq!(decoded.metadata.artist_display().as_deref(), Some("Test Artist"));
        assert_eq!(decoded.metadata.album_name().as_deref(), Some("Test Album"));
        assert_eq!(detect_audio_format(&decoded.audio), "flac");
    }

    #[test]
    fn metadata_accepts_real_legacy_and_dj_shapes() {
        // Real NetEase shape: artist is an array of [name, id] tuples, album is a string.
        let real: NcmMetadata = serde_json::from_str(
            r#"{"format":"mp3","musicName":"春擬き","artist":[["やなぎなぎ","18303"]],"album":"Follow My Tracks"}"#,
        )
        .unwrap();
        assert_eq!(real.title().as_deref(), Some("春擬き"));
        assert_eq!(real.artist_display().as_deref(), Some("やなぎなぎ"));
        assert_eq!(real.album_name().as_deref(), Some("Follow My Tracks"));

        // Legacy object shape.
        let legacy: NcmMetadata = serde_json::from_str(
            r#"{"format":"flac","musicName":"Old","artist":[{"name":"A"}],"album":{"name":"Alb"}}"#,
        )
        .unwrap();
        assert_eq!(legacy.title().as_deref(), Some("Old"));
        assert_eq!(legacy.artist_display().as_deref(), Some("A"));
        assert_eq!(legacy.album_name().as_deref(), Some("Alb"));

        // Multiple artists join with " / ".
        let multi: NcmMetadata = serde_json::from_str(
            r#"{"musicName":"M","artist":[["A","1"],["B","2"]],"album":"Alb2"}"#,
        )
        .unwrap();
        assert_eq!(multi.artist_display().as_deref(), Some("A / B"));

        // DJ program wrapper.
        let dj: NcmMetadata = serde_json::from_str(
            r#"{"programName":"Prog","mainMusic":{"musicName":"Main","artist":[["C","3"]],"album":"D"}}"#,
        )
        .unwrap();
        assert_eq!(dj.title().as_deref(), Some("Prog"));
        assert_eq!(dj.artist_display().as_deref(), Some("C"));
        assert_eq!(dj.album_name().as_deref(), Some("D"));
    }

    #[test]
    fn rejects_bad_magic() {
        let bad = b"NOTENCKED\x00\x00\x00\x00\x00\x00";
        let err = decode_ncm_bytes(bad).unwrap_err();
        assert!(format!("{err}").contains("magic"), "err = {err}");
    }

    #[test]
    fn rejects_truncated_file() {
        let raw = BASE64_STANDARD.decode(FIXTURE_B64).unwrap();
        let err = decode_ncm_bytes(&raw[..40]).unwrap_err();
        assert!(format!("{err}").contains("truncated"), "err = {err}");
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
            let ncm = build_fake_ncm("flac", &format!("song{i}"), b"fLaCpayloadbytes");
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

    #[test]
    fn output_format_follows_actual_audio_not_override() {
        let dir = tempdir();
        let ncm = build_fake_ncm("flac", "Real Flac", b"fLaCpayloadbytes");
        let input = dir.join("real.ncm");
        std::fs::write(&input, &ncm).unwrap();
        // Caller asks for mp3, but the payload is FLAC — we must not write FLAC
        // bytes into a .mp3 filename.
        let opts = NcmOptions {
            output_format: Some("mp3".to_string()),
            output_dir: dir.to_string_lossy().into_owned(),
        };
        let res = convert_ncm(&input, &opts).expect("convert should succeed");
        assert_eq!(res.format, "flac");
        assert!(res.output.ends_with(".flac"));
        assert_eq!(res.title.as_deref(), Some("Real Flac"));
    }

    // ---- helpers used by tests ----

    fn build_aes_ciphertext(key: &[u8; 16], plaintext: &[u8]) -> Vec<u8> {
        use aes::cipher::{block_padding::Pkcs7, BlockEncryptMut};
        let cipher = ecb::Encryptor::<aes::Aes128>::new_from_slice(key).unwrap();
        cipher.encrypt_padded_vec_mut::<Pkcs7>(plaintext)
    }

    fn fake_stream_key() -> Vec<u8> {
        (0u8..64).map(|i| i.wrapping_mul(9).wrapping_add(7)).collect()
    }

    /// Build an NCM file in the *real* on-disk format (XOR masks, no gaps
    /// where real files have none, metadata as prefix+base64+AES+"music:").
    fn build_fake_ncm(format: &str, title: &str, plaintext_audio: &[u8]) -> Vec<u8> {
        let stream_key = fake_stream_key();

        // Core key: XOR 0x64 of AES("neteasecloudmusic" + raw stream key).
        let mut core_plain = CORE_KEY_PREFIX.to_vec();
        core_plain.extend_from_slice(&stream_key);
        let core_cipher = build_aes_ciphertext(&CORE_KEY_AES, &core_plain);
        let core_disk: Vec<u8> = core_cipher.iter().map(|b| b ^ CORE_KEY_XOR).collect();

        // Metadata: XOR 0x63 of ("163 key(Don't modify):" + b64(AES("music:" + json))).
        let metadata_json = serde_json::json!({
            "format": format,
            "musicName": title,
            "artist": [["Test Artist", "1"]],
            "album": "Test Album",
        });
        let mut meta_plain = b"music:".to_vec();
        meta_plain.extend_from_slice(metadata_json.to_string().as_bytes());
        let meta_cipher = build_aes_ciphertext(&META_KEY_AES, &meta_plain);
        let mut meta_ascii = META_KEY_PREFIX.to_vec();
        meta_ascii.extend_from_slice(BASE64_STANDARD.encode(&meta_cipher).as_bytes());
        let meta_disk: Vec<u8> = meta_ascii.iter().map(|b| b ^ META_KEY_XOR).collect();

        // Audio: apply the symmetric XOR stream.
        let key_box = build_key_box(&stream_key);
        let encrypted_audio = decrypt_audio(plaintext_audio, &key_box);

        let cover: &[u8] = b"COVER";

        let mut ncm = Vec::new();
        ncm.extend_from_slice(NCM_MAGIC);
        ncm.extend_from_slice(&[0x01, 0x61]); // gap bytes seen in real files
        ncm.extend_from_slice(&(core_disk.len() as u32).to_le_bytes());
        ncm.extend_from_slice(&core_disk);
        ncm.extend_from_slice(&(meta_disk.len() as u32).to_le_bytes());
        ncm.extend_from_slice(&meta_disk);
        ncm.extend_from_slice(&[0u8; 4]); // CRC32 (skipped)
        ncm.extend_from_slice(&[0u8; 5]); // footer gap (skipped)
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