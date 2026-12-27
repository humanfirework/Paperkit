// src/player/lyrics/vttParser.ts
// WebVTT lyric parser. Handles:
//   - `WEBVTT` header line (and optional NOTE/STYLE/REGION blocks — skipped)
//   - Cue timings `hh:mm:ss.mmm --> hh:mm:ss.mmm` (also `mm:ss.mmm`)
//   - Optional cue identifier line preceding the timing line
//   - Multi-line cue text (joined with a single space)
//   - Optional cue settings after the end time (e.g. `align:start position:50%`)
//
// Each cue becomes one LyricLine with explicit start/endTime taken directly
// from the cue (VTT carries both, unlike LRC).

import type { LyricLine } from '../types';

/** Parse a VTT timestamp (`hh:mm:ss.mmm`, `mm:ss.mmm`, or `ss.mmm`) into seconds. */
function parseVttTime(s: string): number {
  const parts = s.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

const CUE_TIMING_RE = /([\d:.]+)\s*-->\s*([\d:.]+)/;

export function parseVtt(content: string): LyricLine[] {
  if (!content) return [];
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const result: LyricLine[] = [];

  let i = 0;
  // Skip the WEBVTT signature (and any following header lines until blank).
  if (lines[i]?.startsWith('WEBVTT')) {
    i++;
    while (i < lines.length && lines[i].trim() !== '') i++;
  }

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i++;
      continue;
    }

    // Skip NOTE / STYLE / REGION blocks (run until the next blank line).
    if (/^(NOTE|STYLE|REGION)\b/.test(line)) {
      while (i < lines.length && lines[i].trim() !== '') i++;
      continue;
    }

    // Optional cue identifier: a non-timing line whose successor is a timing
    // line. Consume it and fall through to the timing parser.
    if (!line.includes('-->')) {
      const next = lines[i + 1];
      if (next && next.includes('-->')) {
        i++;
      } else {
        i++;
        continue;
      }
    }

    const match = lines[i].match(CUE_TIMING_RE);
    i++;
    if (!match) continue;

    const time = parseVttTime(match[1]);
    const endTime = parseVttTime(match[2]);

    // Collect cue payload until the next blank line.
    const textParts: string[] = [];
    while (i < lines.length && lines[i].trim() !== '') {
      textParts.push(lines[i].trim());
      i++;
    }
    const text = textParts.join(' ').trim();
    if (text) {
      result.push({ time, endTime: endTime > time ? endTime : time, text });
    }
  }

  return result;
}
