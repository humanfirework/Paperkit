// src/player/lyrics/LyricParserFactory.ts
// Format detection + dispatch. `detectFormat` infers the format from the
// filename extension; `parseLyrics` routes to the matching parser. Unknown
// and the LRC-superset karaoke formats (QRC/YRC/KRC) currently fall back to
// the LRC parser — dedicated parsers land in a later task (1.1.6).

import type { LyricLine } from '../types';
import type { LyricFormat } from './types';
import { parseLrc } from './lrcParser';
import { parseVtt } from './vttParser';
import { parseTtml } from './ttmlParser';

export function detectFormat(filename: string): LyricFormat {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.lrc')) return 'lrc';
  if (lower.endsWith('.vtt') || lower.endsWith('.webvtt')) return 'vtt';
  if (lower.endsWith('.ttml') || lower.endsWith('.xml') || lower.endsWith('.dfxp')) return 'ttml';
  if (lower.endsWith('.qrc')) return 'qrc';
  if (lower.endsWith('.yrc')) return 'yrc';
  if (lower.endsWith('.krc')) return 'krc';
  return 'unknown';
}

export function parseLyrics(content: string, format: LyricFormat): LyricLine[] {
  try {
    switch (format) {
      case 'lrc':
        return parseLrc(content);
      case 'vtt':
        return parseVtt(content);
      case 'ttml':
        return parseTtml(content);
      case 'qrc':
      case 'yrc':
      case 'krc':
        // QRC/YRC/KRC are LRC supersets with embedded word timing. For v1 we
        // parse them as plain LRC (word timing is ignored). Dedicated
        // parsers are tracked as Task 1.1.6.
        // NOTE: the empty fall-through above is intentional (shared branch).
        return parseLrc(content);
      case 'unknown':
      default:
        // LRC is the most common on-disk format — best-effort default.
        return parseLrc(content);
    }
  } catch (err) {
    console.warn(`[lyrics] Failed to parse ${format} lyrics:`, err);
    return [];
  }
}
