// src/player/theme/useTheme.ts
// Hook that resolves the active Theme for the current track. Pipeline:
//   1. If track.theme is pre-attached, use it directly.
//   2. Else extract a base theme from the cover (Rust for local paths, canvas
//      for online URLs / base64).
//   3. Optionally enhance with AI (when configured).
//   4. Cache by track.id so toggles are instant.

import { useEffect, useState } from 'react';
import type { Theme, Track } from '../types';
import { extractTheme } from './extractTheme';
import { enhanceThemeWithAi } from './aiTheme';

/** Session cache: track.id → { theme, ts }. Entries expire after 24h so a
 *  long-running session doesn't hold stale themes forever (e.g. if the user
 *  swaps the underlying cover file). */
interface CacheEntry {
  theme: Theme;
  ts: number;
}
const THEME_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const themeCache = new Map<string, CacheEntry>();

/** Get a non-expired cache entry, evicting stale ones as a side effect. */
function getCachedTheme(trackId: string): Theme | null {
  const entry = themeCache.get(trackId);
  if (!entry) return null;
  if (Date.now() - entry.ts > THEME_CACHE_TTL_MS) {
    themeCache.delete(trackId);
    return null;
  }
  return entry.theme;
}

function setCachedTheme(trackId: string, theme: Theme): void {
  themeCache.set(trackId, { theme, ts: Date.now() });
}

export interface UseThemeResult {
  theme: Theme | null;
  isLoading: boolean;
}

export function useTheme(
  track: Track | null,
  /** Up to ~200 chars of lyric text to feed the AI mood estimator. */
  lyricsSummary = '',
): UseThemeResult {
  const [theme, setTheme] = useState<Theme | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const trackId = track?.id;
  const trackTheme = track?.theme;
  const trackPath = track?.path;
  const trackCoverB64 = track?.coverB64;
  const trackCoverUrl = track?.coverUrl;
  const trackSource = track?.source;

  useEffect(() => {
    if (!trackId) {
      setTheme(null);
      return;
    }

    // Pre-attached theme wins immediately.
    if (trackTheme) {
      setCachedTheme(trackId, trackTheme);
      setTheme(trackTheme);
      return;
    }

    const cached = getCachedTheme(trackId);
    if (cached) {
      setTheme(cached);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    // For local tracks, extract from the file path (Rust). For online tracks
    // with a cover URL, use canvas extraction. coverB64 works for both.
    const extractOpts: {
      path?: string;
      coverB64?: string;
      coverUrl?: string;
    } =
      trackSource === 'local' || trackSource === 'converted'
        ? { path: trackPath, coverB64: trackCoverB64 }
        : { coverUrl: trackCoverUrl, coverB64: trackCoverB64 };

    extractTheme(extractOpts)
      .then((base) => {
        if (cancelled || !base) {
          if (!cancelled) setTheme(null);
          return null;
        }
        // AI enhancement is optional and best-effort.
        return enhanceThemeWithAi(trackId!, base, lyricsSummary);
      })
      .then((resolved) => {
        if (cancelled || !resolved) return;
        setCachedTheme(trackId!, resolved);
        setTheme(resolved);
      })
      .catch(() => {
        if (!cancelled) setTheme(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Re-run when the track identity or cover-relevant fields change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, trackTheme, trackPath, trackCoverB64, trackCoverUrl, trackSource, lyricsSummary]);

  return { theme, isLoading };
}
