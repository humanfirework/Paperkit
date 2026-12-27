import {
  Calculator,
  Clock,
  Code2,
  Fingerprint,
  Hash,
  Link2,
  Palette,
  Unlink,
} from 'lucide-react';
import type { CommandMatch } from './types';

// src/command-palette/inlineActions.ts
// Stateless "inline" actions: derivations computed directly from the current
// query, surfaced above the registry list — mirrors Raycast's behaviour where
// typing `12*8` immediately shows `96`, typing `uuid` generates one, pasting a
// JSON string offers to format it, etc.
//
// Design rules:
//   • Pure & synchronous where possible (math, uuid, base64, json, color, url).
//   • Never throw — wrap every derivation in try/catch and return [] on failure.
//   • Each result's primary action copies the value to the clipboard; secondary
//     actions offer alternate encodings / formats.
//   • Detection is conservative: only fire when the input is a near-certain
//     match, so users typing normal commands don't see false-positive inline
//     suggestions polluting the result list.

// Lazy-load mathjs only when needed — keeps the launcher's initial bundle
// small (mathjs is ~500KB). The dynamic import is cached by the bundler.
let mathEval: ((expr: string) => unknown) | null = null;
const loadMathEval = async (): Promise<typeof mathEval> => {
  if (mathEval) return mathEval;
  try {
    const mod = await import('mathjs');
    mathEval = (expr: string) => mod.evaluate(expr);
    return mathEval;
  } catch {
    return null;
  }
};

const copyToClipboard = async (text: string): Promise<void> => {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[inline] clipboard write failed:', err);
  }
};

// ---------- Detectors ----------

/** Pure arithmetic / math expression — digits, operators, parens, common funcs. */
const MATH_RE = /^[\d\s+\-*/().%^,!]+$/;
const MATH_FUNCS_RE = /\b(sin|cos|tan|sqrt|log|ln|abs|exp|floor|ceil|round|pow|max|min)\s*\(/i;

const isMathExpression = (q: string): boolean => {
  const trimmed = q.trim();
  if (trimmed.length < 1) return false;
  // Must contain at least one operator or function call, otherwise it's just a
  // number — not worth surfacing as a calc result.
  if (!/[+\-*/^%]|sqrt|sin|cos|tan|log|ln|abs|exp|floor|ceil|round|pow|max|min/i.test(trimmed)) {
    return false;
  }
  if (MATH_FUNCS_RE.test(trimmed)) return true;
  return MATH_RE.test(trimmed);
};

/** Unix timestamp — 10 digits (seconds) or 13 digits (ms). */
const isTimestamp = (q: string): 's' | 'ms' | null => {
  const t = q.trim();
  if (!/^\d{10}$/.test(t)) {
    if (/^\d{13}$/.test(t)) return 'ms';
    return null;
  }
  return 's';
};

/** Base64 — at least 16 chars, only base64 alphabet, optional = padding. */
const BASE64_RE = /^[A-Za-z0-9+/]{16,}={0,2}$/;
const isBase64 = (q: string): boolean => {
  const t = q.trim();
  if (!BASE64_RE.test(t)) return false;
  // Must be valid UTF-8 when decoded; reject if it decodes to binary garbage.
  try {
    const decoded = atob(t);
    // Heuristic: at least 70% printable ASCII.
    let printable = 0;
    for (let i = 0; i < decoded.length; i++) {
      const c = decoded.charCodeAt(i);
      if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) printable++;
    }
    return decoded.length > 0 && printable / decoded.length > 0.7;
  } catch {
    return false;
  }
};

const isJson = (q: string): boolean => {
  const t = q.trim();
  if (t.length < 2) return false;
  if (!(t.startsWith('{') || t.startsWith('['))) return false;
  try {
    JSON.parse(t);
    return true;
  } catch {
    return false;
  }
};

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/i;
const HSL_RE = /^hsla?\(\s*(-?\d+)\s*,\s*(-?\d+)%\s*,\s*(-?\d+)%\s*(?:,\s*([\d.]+)\s*)?\)$/i;

const isColor = (q: string): 'hex' | 'rgb' | 'hsl' | null => {
  const t = q.trim();
  if (HEX_RE.test(t)) return 'hex';
  if (RGB_RE.test(t)) return 'rgb';
  if (HSL_RE.test(t)) return 'hsl';
  return null;
};

const isUrlEncoded = (q: string): boolean => {
  const t = q.trim();
  if (t.length < 3) return false;
  // %XX sequences — at least one, and the string is not a normal URL.
  if (!/%[0-9a-fA-F]{2}/.test(t)) return false;
  try {
    const decoded = decodeURIComponent(t);
    return decoded !== t && /[\s=&?]/.test(decoded);
  } catch {
    return false;
  }
};

// ---------- Color conversions ----------

interface RGB { r: number; g: number; b: number; a: number; }

const clamp = (n: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, n));

const hexToRgb = (hex: string): RGB => {
  let h = hex.replace('#', '');
  if (h.length === 3) {
    h = h.split('').map((c) => c + c).join('');
  }
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
};

const rgbToHex = ({ r, g, b, a }: RGB): string => {
  const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  const base = `#${h(r)}${h(g)}${h(b)}`;
  return a < 1 ? `${base}${h(a * 255)}` : base;
};

const rgbToHsl = ({ r, g, b, a }: RGB): { h: number; s: number; l: number; a: number } => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100), a };
};

const parseColor = (input: string, kind: 'hex' | 'rgb' | 'hsl'): RGB | null => {
  try {
    if (kind === 'hex') return hexToRgb(input.trim());
    if (kind === 'rgb') {
      const m = RGB_RE.exec(input.trim());
      if (!m) return null;
      return {
        r: parseInt(m[1], 10),
        g: parseInt(m[2], 10),
        b: parseInt(m[3], 10),
        a: m[4] !== undefined ? clamp(parseFloat(m[4]), 0, 1) : 1,
      };
    }
    // hsl → rgb
    const m = HSL_RE.exec(input.trim());
    if (!m) return null;
    const h = parseFloat(m[1]) / 360;
    const s = parseFloat(m[2]) / 100;
    const l = parseFloat(m[3]) / 100;
    const a = m[4] !== undefined ? clamp(parseFloat(m[4]), 0, 1) : 1;
    let r: number, g: number, b: number;
    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p: number, q: number, t: number): number => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }
    return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255), a };
  } catch {
    return null;
  }
};

// ---------- Public API ----------

/**
 * Compute inline actions for the current query. Returns an empty array when
 * the query doesn't match any inline pattern. Returned actions are tagged
 * `group: 'inline'` so the Launcher can surface them above the registry list.
 */
export const getInlineActions = (query: string): CommandMatch[] => {
  const q = query.trim();
  if (!q) return [];
  const out: CommandMatch[] = [];

  // --- Calculator (async; we add a placeholder that resolves on activation) ---
  if (isMathExpression(q)) {
    out.push({
      id: 'inline:calc',
      group: 'inline',
      label: `${q} = …`,
      hint: 'Calculator',
      icon: Calculator,
      action: async () => {
        const ev = await loadMathEval();
        if (!ev) return;
        try {
          const result = ev(q);
          if (result === undefined || result === null) return;
          const str = typeof result === 'number' ? String(Number(result.toFixed(10))) : String(result);
          await copyToClipboard(str);
        } catch {
          /* swallow parse errors */
        }
      },
    });
  }

  // --- UUID (trigger keyword) ---
  if (/^uuid\b/i.test(q) || q.toLowerCase() === 'guid') {
    const generated = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    out.push({
      id: 'inline:uuid',
      group: 'inline',
      label: generated,
      hint: 'UUID v4 · copy',
      icon: Fingerprint,
      action: () => void copyToClipboard(generated),
    });
  }

  // --- Timestamp conversion ---
  const tsKind = isTimestamp(q);
  if (tsKind) {
    const ms = tsKind === 's' ? parseInt(q.trim(), 10) * 1000 : parseInt(q.trim(), 10);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      const iso = d.toISOString();
      const local = d.toLocaleString();
      out.push({
        id: 'inline:ts',
        group: 'inline',
        label: local,
        hint: `ISO: ${iso}`,
        icon: Clock,
        action: () => void copyToClipboard(iso),
        actions: [
          {
            id: 'inline:ts:local',
            label: 'Copy local time',
            icon: Clock,
            action: () => void copyToClipboard(local),
          },
          {
            id: 'inline:ts:unix-s',
            label: 'Copy Unix seconds',
            icon: Clock,
            action: () => void copyToClipboard(String(Math.floor(ms / 1000))),
          },
          {
            id: 'inline:ts:unix-ms',
            label: 'Copy Unix milliseconds',
            icon: Clock,
            action: () => void copyToClipboard(String(ms)),
          },
        ],
      });
    }
  }

  // --- Base64 decode / encode ---
  if (isBase64(q)) {
    try {
      const decoded = atob(q.trim());
      out.push({
        id: 'inline:b64-decode',
        group: 'inline',
        label: decoded.length > 60 ? decoded.slice(0, 60) + '…' : decoded,
        hint: 'Base64 → text · copy',
        icon: Unlink,
        action: () => void copyToClipboard(decoded),
        actions: [
          {
            id: 'inline:b64-reencode',
            label: 'Re-encode to Base64',
            icon: Hash,
            action: () => void copyToClipboard(btoa(decoded)),
          },
        ],
      });
    } catch {
      /* swallow */
    }
  } else {
    // Try encoding as Base64 — only if the input is non-trivial text.
    const t = q.trim();
    if (t.length >= 4 && /[\x20-\x7E]/.test(t) && !/^\d+$/.test(t)) {
      try {
        const encoded = btoa(unescape(encodeURIComponent(t)));
        out.push({
          id: 'inline:b64-encode',
          group: 'inline',
          label: encoded.length > 60 ? encoded.slice(0, 60) + '…' : encoded,
          hint: 'Text → Base64 · copy',
          icon: Hash,
          action: () => void copyToClipboard(encoded),
        });
      } catch {
        /* swallow */
      }
    }
  }

  // --- JSON format / minify ---
  if (isJson(q)) {
    try {
      const parsed = JSON.parse(q);
      const pretty = JSON.stringify(parsed, null, 2);
      const minified = JSON.stringify(parsed);
      out.push({
        id: 'inline:json-format',
        group: 'inline',
        label: `Format JSON · ${pretty.split('\n').length} lines`,
        hint: 'Copy formatted',
        icon: Code2,
        action: () => void copyToClipboard(pretty),
        actions: [
          {
            id: 'inline:json-minify',
            label: 'Copy minified',
            icon: Code2,
            action: () => void copyToClipboard(minified),
          },
        ],
      });
    } catch {
      /* swallow */
    }
  }

  // --- Color conversion ---
  const colorKind = isColor(q);
  if (colorKind) {
    const rgb = parseColor(q, colorKind);
    if (rgb) {
      const hex = rgbToHex(rgb);
      const rgbStr = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
      const rgbaStr = rgb.a < 1 ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${rgb.a})` : rgbStr;
      const hsl = rgbToHsl(rgb);
      const hslStr = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
      out.push({
        id: 'inline:color',
        group: 'inline',
        label: hex,
        hint: `HEX · copy`,
        icon: Palette,
        action: () => void copyToClipboard(hex),
        actions: [
          {
            id: 'inline:color:rgb',
            label: `Copy ${rgbaStr}`,
            icon: Palette,
            action: () => void copyToClipboard(rgbaStr),
          },
          {
            id: 'inline:color:hsl',
            label: `Copy ${hslStr}`,
            icon: Palette,
            action: () => void copyToClipboard(hslStr),
          },
        ],
      });
    }
  }

  // --- URL encode / decode ---
  if (isUrlEncoded(q)) {
    try {
      const decoded = decodeURIComponent(q.trim());
      out.push({
        id: 'inline:url-decode',
        group: 'inline',
        label: decoded.length > 60 ? decoded.slice(0, 60) + '…' : decoded,
        hint: 'URL decode · copy',
        icon: Unlink,
        action: () => void copyToClipboard(decoded),
        actions: [
          {
            id: 'inline:url-reencode',
            label: 'Re-encode URL',
            icon: Link2,
            action: () => void copyToClipboard(encodeURIComponent(decoded)),
          },
        ],
      });
    } catch {
      /* swallow */
    }
  } else if (/\s/.test(q) && q.length >= 4) {
    // Encode text with spaces as URL-encoded.
    try {
      const encoded = encodeURIComponent(q.trim());
      out.push({
        id: 'inline:url-encode',
        group: 'inline',
        label: encoded.length > 60 ? encoded.slice(0, 60) + '…' : encoded,
        hint: 'URL encode · copy',
        icon: Link2,
        action: () => void copyToClipboard(encoded),
      });
    } catch {
      /* swallow */
    }
  }

  return out;
};
