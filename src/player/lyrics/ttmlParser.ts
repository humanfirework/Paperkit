// src/player/lyrics/ttmlParser.ts
// TTML lyric parser. Delegates to `@applemusic-like-lyrics/ttml` (already
// installed), which exposes a `TTMLParser` whose static `parse(xmlStr)`
// returns `{ metadata, lines }` with per-line `startTime`/`endTime` in
// **milliseconds** and per-word `Syllable[]` timing — exactly what we need
// for word-by-word (karaoke) highlighting.
//
// We convert ms → seconds and remap to our `LyricLine[]`/`Word[]` shapes.
// If the package throws (e.g. malformed XML) we fall back to a minimal
// DOMParser-based parser that still extracts `<p begin end>` lines and
// `<span begin end>` word timing.

import { TTMLParser } from '@applemusic-like-lyrics/ttml';
import type { LyricLine, Word } from '../types';

const MS = 1000;

function mapWords(words: { startTime: number; endTime: number; text: string; endsWithSpace?: boolean }[] | undefined): Word[] | undefined {
  if (!Array.isArray(words) || words.length === 0) return undefined;
  return words.map((w) => ({
    time: (w.startTime ?? 0) / MS,
    endTime: (w.endTime ?? 0) / MS,
    // Preserve inter-word spacing — the renderer joins words without spaces.
    text: w.endsWithSpace ? `${w.text} ` : w.text,
  }));
}

/** Parse a TTML time expression (`HH:MM:SS.mmm` / `MM:SS.mmm` / `SS.mmm`). */
function parseTtmlTimeStr(s: string | null): number | undefined {
  if (!s) return undefined;
  const parts = s.trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return undefined;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
}

/** Minimal DOMParser fallback used when the AMLL parser rejects the input. */
function parseTtmlMinimal(content: string): LyricLine[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(content, 'application/xml');
  const ps = Array.from(doc.getElementsByTagName('p'));
  const lines: LyricLine[] = ps
    .map((p): LyricLine => {
      const time = parseTtmlTimeStr(p.getAttribute('begin')) ?? 0;
      const endTime = parseTtmlTimeStr(p.getAttribute('end')) ?? time;
      const spans = Array.from(p.getElementsByTagName('span')).filter(
        (s) => s.getAttribute('begin') || s.getAttribute('end'),
      );
      const words: Word[] | undefined =
        spans.length > 0
          ? spans.map((s) => ({
              time: parseTtmlTimeStr(s.getAttribute('begin')) ?? time,
              endTime: parseTtmlTimeStr(s.getAttribute('end')) ?? endTime,
              text: s.textContent ?? '',
            }))
          : undefined;
      const text = p.textContent?.trim() ?? '';
      return {
        time,
        endTime: endTime > time ? endTime : time,
        text,
        words,
        instrumental: !text,
      };
    })
    .sort((a, b) => a.time - b.time);
  return lines;
}

export function parseTtml(content: string): LyricLine[] {
  if (!content) return [];
  try {
    const result = TTMLParser.parse(content);
    const srcLines = result.lines ?? [];
    const lines: LyricLine[] = srcLines
      .map((l): LyricLine => {
        const text = l.text ?? '';
        const translation = l.translations && l.translations.length > 0 ? l.translations[0].text : undefined;
        return {
          time: (l.startTime ?? 0) / MS,
          endTime: (l.endTime ?? 0) / MS,
          text,
          words: mapWords(l.words),
          translation,
          instrumental: !text,
        };
      })
      .sort((a, b) => a.time - b.time);
    return lines;
  } catch (err) {
    console.warn('[lyrics] AMLL TTML parser failed, falling back to minimal parser:', err);
    return parseTtmlMinimal(content);
  }
}
