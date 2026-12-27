// src/player/theme/extractTheme.ts
// Extract a 5-color Theme from a track's cover art. For local tracks we use
// the Rust `extract_palette` command (histogram-based, fast). For online
// tracks with only a coverUrl, we fall back to a canvas-based pixel sampler
// in the browser. Both paths produce the same Theme shape.

import { invoke } from '@tauri-apps/api/core';
import type { Theme } from '../types';

// ---------------------------------------------------------------------------
// Rust palette response (mirrors converters::palette::ColorInfo)
// ---------------------------------------------------------------------------

interface ColorInfo {
  hex: string;
  r: number;
  g: number;
  b: number;
  population: number;
}

// ---------------------------------------------------------------------------
// Color helpers
// ---------------------------------------------------------------------------

/** Convert "#RRGGBB" → {r,g,b} 0..255. */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

/** RGB → HSL (h/s/l all 0..1). */
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
    }
    h /= 6;
  }
  return { h, s, l };
}

/** HSL → "#RRGGBB". */
function hslToHex(h: number, s: number, l: number): string {
  const hueToRgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = Math.round(hueToRgb(p, q, h + 1 / 3) * 255);
  const g = Math.round(hueToRgb(p, q, h) * 255);
  const b = Math.round(hueToRgb(p, q, h - 1 / 3) * 255);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// ---------------------------------------------------------------------------
// 8-color palette → 5-color Theme mapping
// ---------------------------------------------------------------------------

/** Map a list of dominant colors (with population) into a 5-color Theme.
 *  - background: darkest color
 *  - text: lightest color
 *  - primary: most saturated among top-5
 *  - secondary: second most saturated
 *  - accent: complementary hue to primary */
function paletteToTheme(colors: ColorInfo[]): Theme | null {
  if (colors.length === 0) return null;

  const withHsl = colors.map((c) => {
    const { r, g, b } = c;
    return { ...c, ...rgbToHsl(r, g, b) };
  });

  // Background = darkest (lowest lightness).
  const background = withHsl.reduce((a, b) => (a.l < b.l ? a : b));
  // Text = lightest (highest lightness).
  const text = withHsl.reduce((a, b) => (a.l > b.l ? a : b));

  // Primary/secondary: most saturated in the top half (by population), to
  // avoid picking near-grey background/text colors.
  const topHalf = withHsl.slice(0, Math.max(1, Math.ceil(withHsl.length / 2)));
  const bySat = [...topHalf].sort((a, b) => b.s - a.s);
  const primary = bySat[0] ?? withHsl[0];
  const secondary = bySat[1] ?? bySat[0] ?? withHsl[0];

  // Accent: complementary hue (primary.hue + 0.5), same saturation/lightness
  // adjusted toward vibrant.
  const accentH = (primary.h + 0.5) % 1;
  const accent = hslToHex(accentH, Math.min(1, primary.s + 0.15), 0.55);

  return {
    primary: primary.hex,
    secondary: secondary.hex,
    background: background.hex,
    text: text.hex,
    accent,
  };
}

// ---------------------------------------------------------------------------
// Canvas fallback for online cover URLs
// ---------------------------------------------------------------------------

/** Load an image URL and sample its dominant colors via a canvas. Returns
 *  up to `count` colors sorted by population. Works cross-origin only when
 *  the host sends CORS headers (Netease picUrl does). */
async function extractPaletteFromUrl(
  url: string,
  count: number,
): Promise<ColorInfo[]> {
  const img = new Image();
  // Only set crossOrigin for remote URLs — data:/blob: URLs are same-origin
  // and don't need (and shouldn't have) crossOrigin set. Setting it on a
  // data: URL is harmless, but on a remote host without CORS headers it
  // causes decode() to fail and the canvas to be tainted.
  if (!url.startsWith('data:') && !url.startsWith('blob:')) {
    img.crossOrigin = 'anonymous';
  }
  img.src = url;
  await img.decode().catch(() => {
    throw new Error('image decode failed');
  });

  const canvas = document.createElement('canvas');
  // Down-sample to 64x64 for speed — enough for palette extraction.
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, 64, 64);
  const data = ctx.getImageData(0, 0, 64, 64).data;

  // Same histogram approach as the Rust impl.
  const histogram = new Map<string, { r: number; g: number; b: number; cnt: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const r = (data[i] >> 4) << 4;
    const g = (data[i + 1] >> 4) << 4;
    const b = (data[i + 2] >> 4) << 4;
    const key = `${r},${g},${b}`;
    const entry = histogram.get(key);
    if (entry) entry.cnt++;
    else histogram.set(key, { r, g, b, cnt: 1 });
  }
  const total = [...histogram.values()].reduce((s, e) => s + e.cnt, 0);
  const sorted = [...histogram.values()].sort((a, b) => b.cnt - a.cnt);
  return sorted.slice(0, count).map((e) => ({
    hex: `#${[e.r, e.g, e.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    r: e.r,
    g: e.g,
    b: e.b,
    population: e.cnt / total,
  }));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Extract a Theme from a local file path via the Rust palette command. */
export async function extractThemeFromPath(path: string): Promise<Theme | null> {
  try {
    const colors = await invoke<ColorInfo[]>('extract_palette', {
      input: path,
      count: 8,
    });
    return paletteToTheme(colors);
  } catch (err) {
    console.warn('[theme] extract_palette failed:', err);
    return null;
  }
}

/** Extract a Theme from a cover URL via canvas sampling. */
export async function extractThemeFromUrl(url: string): Promise<Theme | null> {
  try {
    const colors = await extractPaletteFromUrl(url, 8);
    return paletteToTheme(colors);
  } catch (err) {
    console.warn('[theme] canvas extraction failed:', err);
    return null;
  }
}

/** Extract a Theme from a base64 cover (used by local tracks that already
 *  have coverB64 loaded — avoids a round-trip to Rust). */
export async function extractThemeFromBase64(b64: string): Promise<Theme | null> {
  // Use a concrete MIME (image/jpeg) rather than the non-standard wildcard
  // `image/*` — browsers sniff the actual format from the bytes, but a
  // concrete MIME is required by the data: URL spec for decode() to work
  // reliably across browsers.
  return extractThemeFromUrl(`data:image/jpeg;base64,${b64}`);
}

/** Unified entry: pick the right extraction path based on what the track has. */
export async function extractTheme(opts: {
  path?: string;
  coverB64?: string;
  coverUrl?: string;
}): Promise<Theme | null> {
  if (opts.path) return extractThemeFromPath(opts.path);
  if (opts.coverUrl) return extractThemeFromUrl(opts.coverUrl);
  if (opts.coverB64) return extractThemeFromBase64(opts.coverB64);
  return null;
}

// Re-export the color helpers for the AI theme module.
export { hexToRgb, rgbToHsl, hslToHex };
