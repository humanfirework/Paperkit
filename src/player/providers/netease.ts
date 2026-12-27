// src/player/providers/netease.ts
// Netease Cloud Music provider — wraps the Tauri `netease_*` commands with
// typed functions and converts the Rust response shapes (snake_case) into
// the camelCase Online* types. `buildOnlineTrack` resolves a song id into a
// fully-populated Track ready to drop into the playlist.
//
// Lyrics are intentionally NOT fetched here — they're loaded lazily by the
// useLyrics hook once a track starts playing (Task 1.2).

import { invoke } from '@tauri-apps/api/core';
import { pathToId } from '../usePlayer';
import type { Track } from '../types';
import type {
  OnlineLyric,
  OnlineSearchResult,
  OnlineSongDetail,
  OnlineSongUrl,
} from './types';

// ---------------------------------------------------------------------------
// Raw response shapes (mirror the Rust structs in src-tauri/src/netease.rs)
// ---------------------------------------------------------------------------

/** Raw `/search` song row — `cover_url` is snake_case from serde. */
interface RawSearchSong {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover_url: string | null;
}

/** Raw `/song/url/v1` response. */
interface RawSongUrl {
  url: string | null;
  size: number | null;
  type: string | null;
}

/** Raw `/song/detail` response — `cover_url` is snake_case from serde. */
interface RawSongDetail {
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover_url: string | null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Search Netease Cloud Music by keywords. Results are cached for 10 minutes
 * on the Rust side. Returns an empty array when no matches are found.
 */
export async function searchMusic(
  keywords: string,
  limit = 30,
): Promise<OnlineSearchResult[]> {
  const resp = await invoke<{ songs: RawSearchSong[] }>('netease_search', {
    keywords,
    limit,
  });
  return (resp?.songs ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    album: s.album,
    duration: s.duration,
    coverUrl: s.cover_url,
  }));
}

/** Resolve the playable stream URL for a single Netease song id. Throws on
 *  no-copyright / VIP-only / network errors (the Rust side returns Err). */
export async function getSongUrl(id: string): Promise<OnlineSongUrl> {
  const resp = await invoke<RawSongUrl>('netease_song_url', { id });
  return {
    url: resp.url,
    size: resp.size,
    type: resp.type,
  };
}

/** Fetch lyrics (lrc / tlyric / romalrc) for a Netease song id. Empty strings
 *  when Netease has no lyric/translation/romanization. */
export async function getLyric(id: string): Promise<OnlineLyric> {
  return invoke<OnlineLyric>('netease_lyric', { id });
}

/** Fetch detail (title/artist/album/duration/cover) for a Netease song id. */
export async function getSongDetail(id: string): Promise<OnlineSongDetail> {
  const resp = await invoke<RawSongDetail>('netease_song_detail', { id });
  return {
    title: resp.title,
    artist: resp.artist,
    album: resp.album,
    duration: resp.duration,
    coverUrl: resp.cover_url,
  };
}

/**
 * Resolve a Netease song id into a Track ready for the playlist. Fetches the
 * stream URL + metadata in parallel. Returns `null` when no playable URL is
 * available (e.g. no copyright / VIP-only). Lyrics are loaded lazily by
 * useLyrics, not here.
 */
export async function buildOnlineTrack(id: string): Promise<Track | null> {
  const [songUrl, detail] = await Promise.all([
    getSongUrl(id),
    getSongDetail(id),
  ]);
  if (!songUrl.url) return null;
  return {
    id: pathToId(`netease:${id}`),
    path: songUrl.url,
    // Empty title/artist/album fall back to i18n placeholders at the UI
    // layer (PlayerPanel renders `track.title || t('player.untitled')`).
    // Keeping the data layer locale-free avoids stale Chinese strings when
    // the user has switched the UI to English.
    title: detail.title || '',
    artist: detail.artist || undefined,
    album: detail.album || undefined,
    duration: detail.duration || undefined,
    coverUrl: detail.coverUrl ?? undefined,
    source: 'netease',
    onlineId: id,
  };
}
