// src/player/lyrics/lrcParser.ts
// LRC lyric parser. Handles the common on-disk LRC dialects:
//   - Multiple timestamps on one line: `[00:01.00][00:05.00]text`
//   - Timestamps `[mm:ss.xx]`, `[mm:ss.xxx]`, or `[mm:ss]` (also `[mm:ss:xx]`)
//   - Metadata tags `[ti:...]`, `[ar:...]`, `[al:...]`, `[by:...]`, `[offset:...]`
//     — these carry no `mm:ss` timestamp so they are skipped automatically.
//
// endTime is computed from the next line's start time; the final line gets
// `Infinity` (the consumer clamps against track duration when rendering).

import type { LyricLine } from '../types';

/** Global regex — must reset lastIndex before each matchAll. Captures:
 *  1 = minutes, 2 = seconds, 3 = optional fractional (2 or 3 digits). */
const LRC_TIMESTAMP_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

interface RawEntry {
  time: number;
  text: string;
}

/** Convert a fractional-seconds string to a seconds offset. `.xx` is
 *  centiseconds (2 digits), `.xxx` is milliseconds (3 digits); a single
 *  digit or bare number is treated as seconds. */
function fractionalToSeconds(frac: string): number {
  if (frac.length === 2) return parseInt(frac, 10) / 100;
  if (frac.length === 3) return parseInt(frac, 10) / 1000;
  return parseInt(frac, 10);
}

export function parseLrc(content: string): LyricLine[] {
  if (!content) return [];
  const rawLines = content.replace(/\r\n?/g, '\n').split('\n');
  const entries: RawEntry[] = [];

  for (const raw of rawLines) {
    const line = raw.replace(/\s+$/g, '');
    if (line.trim() === '') continue;

    LRC_TIMESTAMP_RE.lastIndex = 0;
    const matches = [...line.matchAll(LRC_TIMESTAMP_RE)];
    if (matches.length === 0) continue; // metadata or plain text — skip

    // Text is whatever follows the final (rightmost) timestamp.
    const last = matches[matches.length - 1];
    if (last.index == null) continue;
    const text = line.slice(last.index + last[0].length).trim();

    for (const m of matches) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const frac = m[3] ? fractionalToSeconds(m[3]) : 0;
      const time = min * 60 + sec + frac;
      if (Number.isFinite(time)) {
        entries.push({ time, text });
      }
    }
  }

  entries.sort((a, b) => a.time - b.time);

  const result: LyricLine[] = entries.map((e, i) => ({
    time: e.time,
    endTime: i < entries.length - 1 ? entries[i + 1].time : Infinity,
    text: e.text,
  }));

  return result;
}
