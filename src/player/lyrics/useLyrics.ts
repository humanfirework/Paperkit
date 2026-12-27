// src/player/lyrics/useLyrics.ts
// React hook that resolves lyrics for the current track and tracks the
// active line via binary search over playback time.
//
// Load priority (per spec Task 1.2):
//   1. track.lyrics (pre-attached, e.g. embedded or set by the online provider)
//   2. A sibling lyric file next to the track (.lrc/.vtt/.ttml) — local only
//   3. Online fetch via `invoke('netease_lyric', { id })` when onlineId exists
//   4. Local tracks without onlineId → empty (fuzzy online matching is a
//      later task — see TODO below).
//
// Loaded lyrics are cached in a module-level Map keyed by track.id so track
// toggles within a session are instant. The hook cleans up on track change.

import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { usePlayer } from '../usePlayer';
import type { LyricLine, Track } from '../types';
import { parseLyrics } from './LyricParserFactory';
import type { LyricFormat } from './types';

/** Session-level cache: track.id → parsed lines. Survives re-renders. */
const lyricCache = new Map<string, LyricLine[]>();

/** Shape of the Netease `/lyric` response (the Rust proxy may return either
 *  the raw nested object or a bare LRC string). */
interface OnlineLyricResponse {
  lrc?: { lyric?: string } | string;
  tlyric?: { lyric?: string } | string;
}

/** Split an absolute path into { dir, base } handling both `/` and `\`. */
function splitPath(p: string): { dir: string; base: string } {
  const sep = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  if (sep === -1) return { dir: '', base: p };
  return { dir: p.slice(0, sep + 1), base: p.slice(sep + 1) };
}

/** Re-join dir + name preserving the separator already present in `dir`. */
function joinPath(dir: string, name: string): string {
  return dir === '' ? name : dir + name;
}

/** Try to load a sibling lyric file (.lrc/.vtt/.ttml) beside the track. */
async function tryLoadSiblingLyrics(trackPath: string): Promise<LyricLine[]> {
  const { dir, base } = splitPath(trackPath);
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const candidates: { ext: string; format: LyricFormat }[] = [
    { ext: '.lrc', format: 'lrc' },
    { ext: '.vtt', format: 'vtt' },
    { ext: '.ttml', format: 'ttml' },
  ];
  for (const { ext, format } of candidates) {
    try {
      const content = await readTextFile(joinPath(dir, stem + ext));
      const parsed = parseLyrics(content, format);
      if (parsed.length > 0) return parsed;
    } catch {
      // File missing / unreadable — try the next candidate.
    }
  }
  return [];
}

/** Normalize the Netease lyric response into LyricLine[], attaching
 *  translations (tlyric) by line index as a best effort. */
function normalizeOnlineLyrics(res: unknown): LyricLine[] {
  if (typeof res === 'string') return parseLyrics(res, 'lrc');
  const obj = res as OnlineLyricResponse | null | undefined;
  if (!obj) return [];

  const lrcStr = typeof obj.lrc === 'string' ? obj.lrc : obj.lrc?.lyric;
  if (!lrcStr) return [];
  const lines = parseLyrics(lrcStr, 'lrc');
  if (lines.length === 0) return [];

  const tlyricStr = typeof obj.tlyric === 'string' ? obj.tlyric : obj.tlyric?.lyric;
  if (tlyricStr) {
    const translations = parseLyrics(tlyricStr, 'lrc');
    for (let i = 0; i < lines.length && i < translations.length; i++) {
      if (translations[i].text) {
        lines[i] = { ...lines[i], translation: translations[i].text };
      }
    }
  }
  return lines;
}

async function loadOnlineLyrics(id: string): Promise<LyricLine[]> {
  const res = await invoke<unknown>('netease_lyric', { id });
  return normalizeOnlineLyrics(res);
}

/** Resolve lyrics for a track following the load priority above. */
async function loadLyrics(track: Track): Promise<LyricLine[]> {
  if (track.source === 'local' || track.source === 'converted') {
    const fromFile = await tryLoadSiblingLyrics(track.path);
    if (fromFile.length > 0) return fromFile;
  }
  if (track.onlineId) {
    try {
      return await loadOnlineLyrics(track.onlineId);
    } catch (err) {
      console.warn(`[lyrics] Online lyric fetch failed for ${track.onlineId}:`, err);
      return [];
    }
  }
  // TODO(Task 1.2.3): fuzzy online matching for local tracks without onlineId
  // (search by title+artist+duration, then fetch the lyric). Skipped in v1.
  return [];
}

/** Binary search for the last line whose `time` <= t.
 *  Returns -1 when `lines` is empty or `t` is before the first line. */
function findCurrentLineIndex(lines: LyricLine[], t: number): number {
  if (lines.length === 0 || t < lines[0].time) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let result = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return result;
}

export interface UseLyricsResult {
  lines: LyricLine[];
  currentIndex: number;
  isLoading: boolean;
}

export function useLyrics(track: Track | null): UseLyricsResult {
  // NOTE: we do NOT subscribe to `currentTime` here. currentTime updates ~4×/sec
  // (timeupdate event) and subscribing would force every consumer of this
  // hook (PlayerPanel, VisualizerStage) to re-render 4×/sec — even though
  // `currentIndex` only changes every few seconds. Instead we read it
  // imperatively via a manual store subscription and only bump state when
  // the computed line index actually changes.
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isLoading, setIsLoading] = useState(false);

  // Keep a ref to the latest lines so the currentTime subscription callback
  // can run the binary search without re-subscribing on every lines change.
  const linesRef = useRef<LyricLine[]>([]);
  linesRef.current = lines;

  const trackId = track?.id;
  const trackLyrics = track?.lyrics;
  const trackPath = track?.path;
  const trackOnlineId = track?.onlineId;
  const trackSource = track?.source;

  // --- Lyric loading effect (runs on track change) ---
  useEffect(() => {
    if (!trackId) {
      setLines([]);
      setCurrentIndex(-1);
      setIsLoading(false);
      return;
    }

    // Pre-attached lyrics win immediately.
    if (trackLyrics && trackLyrics.length > 0) {
      lyricCache.set(trackId, trackLyrics);
      setLines(trackLyrics);
      setCurrentIndex(-1);
      setIsLoading(false);
      return;
    }

    const cached = lyricCache.get(trackId);
    if (cached) {
      setLines(cached);
      setCurrentIndex(-1);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setLines([]);
    setCurrentIndex(-1);
    loadLyrics(track!)
      .then((loaded) => {
        if (cancelled) return;
        lyricCache.set(trackId, loaded);
        setLines(loaded);
      })
      .catch(() => {
        if (!cancelled) setLines([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Re-run only when the track identity or its load-relevant fields change.
    // trackLyrics is included so lazily-attached lyrics are picked up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, trackLyrics, trackPath, trackOnlineId, trackSource]);

  // --- currentTime → currentIndex (only re-renders when index changes) ---
  useEffect(() => {
    // Compute the initial index from the current store state.
    const t0 = usePlayer.getState().currentTime;
    const idx0 = findCurrentLineIndex(linesRef.current, t0);
    setCurrentIndex(idx0);

    // Subscribe to currentTime changes and only update state when the
    // computed line index actually differs. This avoids 4Hz re-renders.
    return usePlayer.subscribe(
      (state, prev) => {
        if (state.currentTime === prev.currentTime) return;
        const idx = findCurrentLineIndex(linesRef.current, state.currentTime);
        setCurrentIndex((cur) => (cur === idx ? cur : idx));
      },
    );
  }, []);

  return { lines, currentIndex, isLoading };
}
