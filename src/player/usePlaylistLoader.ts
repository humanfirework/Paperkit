import { invoke } from '@tauri-apps/api/core';
import { pathToId, usePlayer } from './usePlayer';
import type { Track } from './types';

// src/player/usePlaylistLoader.ts
// Bridge between the Rust sidecar (read_audio_metadata) and the usePlayer
// store. Handles single + batch metadata loads with a tiny concurrency limit
// to avoid hammering the Python sidecar when restoring a long playlist.

interface RawMetadata {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  duration?: number | null;
  cover_b64?: string | null;
  // Sidecar also returns `raw` (full mutagen dump) — intentionally ignored.
}

/** Derive a display title from a path when metadata is missing. */
const titleFromPath = (path: string): string => {
  const clean = path.replace(/\\/g, '/');
  const file = clean.split('/').pop() ?? path;
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : file;
};

/**
 * Load metadata for a single file via the Rust `read_audio_metadata` command.
 * Outside of Tauri (browser preview) the invoke will reject — caller should
 * fall back to a path-only Track.
 */
export const loadTrackMetadata = async (
  path: string,
  source: 'local' | 'converted' = 'local',
): Promise<Track> => {
  let meta: RawMetadata = {};
  try {
    meta = await invoke<RawMetadata>('read_audio_metadata', { path });
  } catch (err) {
    console.warn('[player] read_audio_metadata failed for', path, err);
  }

  return {
    id: pathToId(path),
    path,
    title: meta.title ?? titleFromPath(path),
    artist: meta.artist ?? undefined,
    album: meta.album ?? undefined,
    duration: meta.duration ?? undefined,
    coverB64: meta.cover_b64 ?? undefined,
    source,
  };
};

const CONCURRENCY = 4;

/**
 * Load metadata for many paths, throttled to CONCURRENCY parallel invokes.
 * Returns tracks in input order. Failures degrade gracefully to path-derived
 * stubs so a single bad file doesn't break the whole batch.
 */
export const loadTracksFromPaths = async (
  paths: string[],
  source: 'local' | 'converted' = 'local',
): Promise<Track[]> => {
  if (paths.length === 0) return [];
  const results: Track[] = new Array(paths.length);

  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(CONCURRENCY, paths.length) },
    async () => {
      while (cursor < paths.length) {
        const idx = cursor++;
        results[idx] = await loadTrackMetadata(paths[idx], source);
      }
    },
  );

  await Promise.all(workers);
  return results;
};

/**
 * Convenience wrapper for tracks produced by a converter pass — same as
 * loadTracksFromPaths but tags the source as 'converted' so the UI can show
 * a small badge on freshly-transcoded items.
 */
export const loadFromConverted = (outputs: string[]): Promise<Track[]> =>
  loadTracksFromPaths(outputs, 'converted');

/**
 * Reload metadata for every track currently in the playlist whose metadata
 * looks thin (i.e. restored from persist with only path/source). Used once at
 * app boot to repopulate titles / covers / durations. No-ops on tracks that
 * already have rich metadata.
 *
 * Returns the count of tracks that were refreshed.
 */
export const refreshPlaylistMetadata = async (): Promise<number> => {
  const { playlist, upsertTrack, setLoadingMeta } = usePlayer.getState();
  const stale = playlist.filter((t) => !t.duration && !t.coverB64 && t.artist === undefined);
  if (stale.length === 0) return 0;

  setLoadingMeta(true);
  try {
    // Reuse the throttled batch loader, then push each back into the store.
    const paths = stale.map((t) => t.path);
    const sources = new Map(stale.map((t) => [t.path, t.source]));
    const refreshed = await loadTracksFromPaths(
      paths,
      'local', // source preserved per-track via upsertTrack merge
    );
    for (const track of refreshed) {
      upsertTrack({ ...track, source: sources.get(track.path) ?? 'local' });
    }
    return refreshed.length;
  } finally {
    setLoadingMeta(false);
  }
};
