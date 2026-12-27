// src/player/theme/useAlbumThemeTint.ts
// Bridge between the player's album-art palette and the global Liquid Glass
// CSS variables. Mount once at the App root (AppShell) — when a track is
// playing, this hook extracts the cover's primary color and injects it as
// `--glass-tint` so every .glass / .glass-strong / .glass-subtle surface in
// the app subtly shifts hue with the music. When playback stops or the user
// prefers reduced transparency, the tint resets to transparent.
//
// This is the single lever that makes the whole UI feel "alive" with the
// music — Sidebar, CommandPalette, Modal overlays all pick up the tint
// automatically without per-component wiring.
//
// The hook calls useTheme() — the same hook PlayerPanel's visualizer uses.
// The themeCache in useTheme.ts is module-level, so the second call here is
// a cheap cache hit (no duplicate Rust extraction or canvas sampling).

import { useEffect } from 'react';
import { usePlayer, selectCurrentTrack } from '../usePlayer';
import { useTheme } from './useTheme';

/** Convert "#RRGGBB" → "rgba(r,g,b,alpha)" — used because CSS custom
 *  properties don't compose well with separate alpha channels. */
function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Returns true when the OS reports the user has requested reduced
 *  transparency (Windows "Make everything bigger" / macOS "Reduce
 *  transparency"). We bail out of the tint in that case so the glass
 *  stays neutral for legibility. */
const prefersReducedTransparency = (): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
};

/** Inject (or clear) the album tint CSS variables on the document root.
 *  - `--glass-tint`         low-opacity tint for the glass background layer
 *  - `--glass-tint-strong`  medium-opacity tint for stronger surfaces
 *  - `--color-accent-dynamic` the raw primary color, exposed so any
 *    component that wants to "match the music" (e.g. the now-playing
 *    ring, lyric highlight) can read it without re-extracting.
 *
 *  When `primary` is null (idle / loading / reduced transparency), all
 *  three are reset to transparent / inherit so the glass returns to its
 *  neutral state. */
const applyTint = (primary: string | null): void => {
  const root = document.documentElement;
  if (!primary || prefersReducedTransparency()) {
    root.style.setProperty('--glass-tint', 'transparent');
    root.style.setProperty('--glass-tint-strong', 'transparent');
    root.style.removeProperty('--color-accent-dynamic');
    return;
  }
  root.style.setProperty('--glass-tint', hexToRgba(primary, 0.10));
  root.style.setProperty('--glass-tint-strong', hexToRgba(primary, 0.22));
  root.style.setProperty('--color-accent-dynamic', primary);
};

/** Hook: subscribe to the current track, extract its theme, inject the tint.
 *  Mount once in AppShell — no props, no return value. */
export const useAlbumThemeTint = (): void => {
  const track = usePlayer(selectCurrentTrack);
  const { theme } = useTheme(track);

  useEffect(() => {
    applyTint(theme?.primary ?? null);
    return () => {
      // On unmount, clear the tint so a hot-reloading dev session doesn't
      // leave a stale album color in place.
      applyTint(null);
    };
  }, [theme?.primary]);

  // Listen for OS-level reduced-transparency changes — if the user toggles
  // the setting mid-session, immediately clear the tint for legibility.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const handler = () => applyTint(theme?.primary ?? null);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme?.primary]);
};
