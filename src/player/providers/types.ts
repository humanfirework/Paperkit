// src/player/providers/types.ts
// Provider-agnostic online music types. These mirror the Rust response
// structs in src-tauri/src/netease.rs but use camelCase to match the rest
// of the frontend. The netease.ts wrapper converts snake_case -> camelCase
// at the invoke boundary so consumers never see snake_case keys.

export interface OnlineSearchResult {
  id: string;
  title: string;
  artist: string;
  album: string;
  /** Duration in seconds. */
  duration: number;
  coverUrl: string | null;
}

export interface OnlineSongUrl {
  url: string | null;
  size: number | null;
  /** MIME-ish audio type: `mp3` / `flac` / ... */
  type: string | null;
}

export interface OnlineLyric {
  /** Main lyric in LRC format (`[mm:ss.xx]text`). */
  lrc: string;
  /** Translation lyric (LRC format), if any. */
  tlyric: string;
  /** Romanization lyric (LRC format), if any. */
  romalrc: string;
}

export interface OnlineSongDetail {
  title: string;
  artist: string;
  album: string;
  /** Duration in seconds. */
  duration: number;
  coverUrl: string | null;
}
