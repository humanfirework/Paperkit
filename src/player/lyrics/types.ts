// src/player/lyrics/types.ts
// Self-contained type entry point for the lyrics subsystem. Re-exports the
// shared LyricLine / Word shapes from the player types (single source of
// truth — never redefined here) and adds the LyricFormat discriminator used
// by the parser factory to dispatch to the correct parser.

export type { LyricLine, Word } from '../types';

/** Supported lyric container formats. `unknown` triggers a best-effort LRC
 *  parse since LRC is by far the most common on-disk format. */
export type LyricFormat = 'lrc' | 'vtt' | 'ttml' | 'qrc' | 'yrc' | 'krc' | 'unknown';
