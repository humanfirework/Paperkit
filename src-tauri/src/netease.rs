//! Netease Cloud Music API proxy — Task 0.2 of the elevate-player-to-folia-grade spec.
//!
//! Wraps the public NeteaseCloudMusicApiEnhanced endpoints (search, song/url,
//! lyric, song/detail) behind async functions that return friendly Chinese
//! error messages. A 10-minute in-memory cache backs search results and
//! lyrics to cut redundant requests.
//!
//! The API base URL is configurable at runtime via the `NETEASE_API_BASE`
//! environment variable, falling back to the public demo instance
//! `https://netease-cloud-music-api-mauve.vercel.app` when unset.
//!
//! All HTTP traffic goes through a single shared `reqwest::Client` (Lazy,
//! 10s timeout, `Nexus/2.0` User-Agent). Response bodies are parsed
//! with `serde_json::Value` because Netease's shape varies per endpoint and
//! embeds several layers of nesting (`{code, result:{songs:[...]}}`,
//! `{code, data:[{...}]}`, `{code, lrc:{lyric:...}}`, ...).

use std::collections::HashMap;
use std::time::{Duration, Instant};

use once_cell::sync::Lazy;
use serde::Serialize;
use serde_json::Value;
use tokio::sync::RwLock;

/// Default public demo instance of NeteaseCloudMusicApiEnhanced.
const DEFAULT_API_BASE: &str = "https://netease-cloud-music-api-mauve.vercel.app";

/// Cache TTL: 10 minutes.
const CACHE_TTL: Duration = Duration::from_secs(10 * 60);

/// Shared HTTP client. 10s timeout, Nexus/2.0 UA, rustls TLS.
static HTTP: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("Paperkit/2.0")
        .build()
        .expect("failed to build reqwest client for netease module")
});

/// In-memory cache. Key is `format!("{endpoint}:{id_or_keywords}")`.
/// Value is `(inserted_at, raw_body_bytes)`.
static CACHE: Lazy<RwLock<HashMap<String, (Instant, Vec<u8>)>>> =
    Lazy::new(|| RwLock::new(HashMap::new()));

// ---------------------------------------------------------------------------
// Response structs (cross the Tauri IPC boundary as JSON)
// ---------------------------------------------------------------------------

/// One song row in a `/search` result.
#[derive(Debug, Serialize)]
pub struct SearchResult {
    /// Netease numeric song id (stringified — frontend treats it as opaque token).
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    /// Duration in seconds (Netease returns milliseconds).
    pub duration: u32,
    pub cover_url: Option<String>,
}

/// `/search` response.
#[derive(Debug, Serialize)]
pub struct SearchResponse {
    pub songs: Vec<SearchResult>,
}

/// `/song/url/v1` response.
#[derive(Debug, Serialize)]
pub struct SongUrlResponse {
    pub url: Option<String>,
    pub size: Option<u64>,
    /// MIME-ish audio type: `mp3` / `flac` / ...
    #[serde(rename = "type")]
    pub r#type: Option<String>,
}

/// `/lyric` response. Empty strings when Netease has no lyric/translation/romalrc.
#[derive(Debug, Serialize)]
pub struct LyricResponse {
    /// Main lyric in LRC format (`[mm:ss.xx]text`).
    pub lrc: String,
    /// Translation lyric (LRC format), if any.
    pub tlyric: String,
    /// Romanization lyric (LRC format), if any.
    pub romalrc: String,
}

/// `/song/detail` response.
#[derive(Debug, Serialize)]
pub struct SongDetailResponse {
    pub title: String,
    pub artist: String,
    pub album: String,
    /// Duration in seconds.
    pub duration: u32,
    pub cover_url: Option<String>,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Resolve the API base URL from `NETEASE_API_BASE`, falling back to the
/// default demo instance when unset or empty.
fn api_base() -> String {
    std::env::var("NETEASE_API_BASE")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_API_BASE.to_string())
}

/// Read a cached entry, returning the raw body bytes if still fresh.
async fn cache_get(key: &str) -> Option<Vec<u8>> {
    let map = CACHE.read().await;
    let (at, body) = map.get(key)?;
    if at.elapsed() < CACHE_TTL {
        Some(body.clone())
    } else {
        None
    }
}

/// Insert (or overwrite) a cache entry.
async fn cache_put(key: String, body: Vec<u8>) {
    let mut map = CACHE.write().await;
    map.insert(key, (Instant::now(), body));
}

/// GET `{base}{path}` with query params. Returns the raw body bytes on success.
///
/// Maps reqwest errors to friendly Chinese strings and HTTP non-200 to a
/// Chinese status line. The caller is responsible for parsing the body and
/// checking the inner Netease `code` field.
async fn get_raw(path: &str, query: &[(&str, &str)]) -> Result<Vec<u8>, String> {
    let url = format!("{}{}", api_base(), path);
    let resp = HTTP
        .get(&url)
        .query(query)
        .send()
        .await
        .map_err(|e| format!("网络请求失败：{e}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("网易云 API 返回错误：{status}"));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取响应失败：{e}"))?
        .to_vec();
    Ok(bytes)
}

/// Same as [`get_raw`], but returns the body parsed as a `serde_json::Value`.
async fn get_json(path: &str, query: &[(&str, &str)]) -> Result<Value, String> {
    let bytes = get_raw(path, query).await?;
    serde_json::from_slice::<Value>(&bytes).map_err(|e| format!("解析 JSON 失败：{e}"))
}

/// Extract the Netease top-level `code` field (defaults to 0 when absent).
fn netease_code(v: &Value) -> i64 {
    v.get("code").and_then(|c| c.as_i64()).unwrap_or(0)
}

/// Pull a string out of a `Value` with `""` fallback (never panics).
fn str_or_empty(v: &Value) -> String {
    v.as_str().map(|s| s.to_string()).unwrap_or_default()
}

/// Pull a string out of a nested `Value` path, with `""` fallback.
fn nested_str<'a>(v: &'a Value, path: &[&str]) -> &'a str {
    let mut cur = v;
    for seg in path {
        cur = match cur.get(seg) {
            Some(n) => n,
            None => return "",
        };
    }
    cur.as_str().unwrap_or("")
}

// ---------------------------------------------------------------------------
// Public API functions
// ---------------------------------------------------------------------------

/// Search Netease Cloud Music by `keywords`.
///
/// Calls `/search` with `limit` (default 30). Results are cached for 10
/// minutes keyed by `search:{keywords}`. Each `SearchResult` carries the
/// song id, title, joined artist names, album name, duration in seconds,
/// and cover URL.
pub async fn netease_search(
    keywords: String,
    limit: u32,
) -> Result<SearchResponse, String> {
    let cache_key = format!("search:{keywords}");
    let limit_str = limit.to_string();

    let body = match cache_get(&cache_key).await {
        Some(b) => b,
        None => {
            let bytes = get_raw(
                "/search",
                &[("keywords", keywords.as_str()), ("limit", limit_str.as_str())],
            )
            .await?;
            cache_put(cache_key, bytes.clone()).await;
            bytes
        }
    };

    let v: Value =
        serde_json::from_slice(&body).map_err(|e| format!("解析 JSON 失败：{e}"))?;

    if netease_code(&v) != 200 {
        let msg = v
            .get("message")
            .or_else(|| v.get("msg"))
            .and_then(|m| m.as_str())
            .unwrap_or("未知错误");
        return Err(format!("搜索失败：{msg}"));
    }

    let songs_arr = v
        .get("result")
        .and_then(|r| r.get("songs"))
        .and_then(|s| s.as_array())
        .ok_or_else(|| "搜索失败：响应缺少 songs 字段".to_string())?;

    let mut songs = Vec::with_capacity(songs_arr.len());
    for s in songs_arr {
        let id = s
            .get("id")
            .and_then(|i| i.as_i64())
            .map(|i| i.to_string())
            .unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        let title = str_or_empty(s.get("name").unwrap_or(&Value::Null));
        let artist = s
            .get("artists")
            .and_then(|a| a.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| a.get("name").and_then(|n| n.as_str()))
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .unwrap_or_default();
        let album = nested_str(s, &["album", "name"]).to_string();
        let duration_ms = s
            .get("duration")
            .and_then(|d| d.as_i64())
            .unwrap_or(0);
        let cover_url = {
            let raw = nested_str(s, &["album", "picUrl"]).to_string();
            if raw.is_empty() { None } else { Some(raw) }
        };
        songs.push(SearchResult {
            id,
            title,
            artist,
            album,
            duration: (duration_ms / 1000) as u32,
            cover_url,
        });
    }

    Ok(SearchResponse { songs })
}

/// Resolve the playable URL for a single song.
///
/// Calls `/song/url/v1` with `level=exhigh`. Returns the first non-null
/// entry in the `data` array. Returns `无版权或需要 VIP` when no playable
/// URL is available.
pub async fn netease_song_url(id: String) -> Result<SongUrlResponse, String> {
    let v = get_json("/song/url/v1", &[("id", id.as_str()), ("level", "exhigh")]).await?;

    if netease_code(&v) != 200 {
        let msg = v
            .get("message")
            .or_else(|| v.get("msg"))
            .and_then(|m| m.as_str())
            .unwrap_or("未知错误");
        return Err(format!("获取播放地址失败：{msg}"));
    }

    let data = v
        .get("data")
        .and_then(|d| d.as_array())
        .ok_or_else(|| "获取播放地址失败：响应缺少 data 字段".to_string())?;

    let first = data
        .first()
        .ok_or_else(|| "无版权或需要 VIP".to_string())?;

    let url = first
        .get("url")
        .and_then(|u| u.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "无版权或需要 VIP".to_string())?;

    let size = first.get("size").and_then(|s| s.as_u64());
    let r#type = first
        .get("type")
        .and_then(|t| t.as_str())
        .map(|s| s.to_string());

    Ok(SongUrlResponse {
        url: Some(url),
        size,
        r#type,
    })
}

/// Fetch lyrics for a song.
///
/// Calls `/lyric`. Returns empty strings for any of `lrc`/`tlyric`/`romalrc`
/// that Netease does not provide. Cached for 10 minutes keyed by `lyric:{id}`.
pub async fn netease_lyric(id: String) -> Result<LyricResponse, String> {
    let cache_key = format!("lyric:{id}");

    let body = match cache_get(&cache_key).await {
        Some(b) => b,
        None => {
            let bytes = get_raw("/lyric", &[("id", id.as_str())]).await?;
            cache_put(cache_key, bytes.clone()).await;
            bytes
        }
    };

    let v: Value =
        serde_json::from_slice(&body).map_err(|e| format!("解析 JSON 失败：{e}"))?;

    if netease_code(&v) != 200 {
        let msg = v
            .get("message")
            .or_else(|| v.get("msg"))
            .and_then(|m| m.as_str())
            .unwrap_or("未知错误");
        return Err(format!("获取歌词失败：{msg}"));
    }

    let lrc = nested_str(&v, &["lrc", "lyric"]).to_string();
    let tlyric = nested_str(&v, &["tlyric", "lyric"]).to_string();
    let romalrc = nested_str(&v, &["romalrc", "lyric"]).to_string();

    Ok(LyricResponse {
        lrc,
        tlyric,
        romalrc,
    })
}

/// Fetch detail for a single song.
///
/// Calls `/song/detail` with `ids={id}`. Returns title/artist/album/duration
/// (seconds)/cover URL.
pub async fn netease_song_detail(id: String) -> Result<SongDetailResponse, String> {
    let v = get_json("/song/detail", &[("ids", id.as_str())]).await?;

    if netease_code(&v) != 200 {
        let msg = v
            .get("message")
            .or_else(|| v.get("msg"))
            .and_then(|m| m.as_str())
            .unwrap_or("未知错误");
        return Err(format!("获取歌曲详情失败：{msg}"));
    }

    let s = v
        .get("songs")
        .and_then(|s| s.as_array())
        .and_then(|arr| arr.first())
        .ok_or_else(|| "获取歌曲详情失败：响应缺少 songs 字段".to_string())?;

    let title = str_or_empty(s.get("name").unwrap_or(&Value::Null));
    let artist = s
        .get("ar")
        .and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|a| a.get("name").and_then(|n| n.as_str()))
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default();
    let album = nested_str(s, &["al", "name"]).to_string();
    let duration_ms = s.get("dt").and_then(|d| d.as_i64()).unwrap_or(0);
    let cover_url = {
        let raw = nested_str(s, &["al", "picUrl"]).to_string();
        if raw.is_empty() { None } else { Some(raw) }
    };

    Ok(SongDetailResponse {
        title,
        artist,
        album,
        duration: (duration_ms / 1000) as u32,
        cover_url,
    })
}
