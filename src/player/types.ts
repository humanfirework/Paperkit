// src/player/types.ts
// Player types for the Folia-grade immersive music experience.
// Tracks can originate locally (file), from a converter output, or from an
// online provider (Netease). Online tracks carry `onlineId` + `coverUrl` and
// stream by URL; lyrics/theme are attached lazily after the track loads.

// ---------------------------------------------------------------------------
// Track
// ---------------------------------------------------------------------------

export interface Track {
  /** Unique id (derived from path hash or online id — see usePlayer.pathToId). */
  id: string;
  /** Absolute filesystem path for local tracks, or the stream URL for online
   *  tracks. The audio element loads this directly. */
  path: string;
  title: string;
  artist?: string;
  album?: string;
  /** Duration in seconds. */
  duration?: number;
  /** Base64-encoded cover art (without data: prefix) for local tracks. */
  coverB64?: string;
  /** Cover URL for online tracks (loaded lazily, cached as data URL). */
  coverUrl?: string;
  /** Origin of the track. */
  source: 'local' | 'converted' | 'netease';
  /** Online song id (NeteaseCloudMusic song id) for online tracks. */
  onlineId?: string;
  /** Pre-loaded lyrics (attached lazily by useLyrics). */
  lyrics?: LyricLine[];
  /** Pre-generated theme (attached lazily by the theme pipeline). */
  theme?: Theme;
}

export type PlayMode = 'single' | 'list' | 'shuffle';

export type PlayerStatus = 'idle' | 'playing' | 'paused' | 'error' | 'buffering';

/** Minimal persisted shape for a track (see usePlayer.partialize). */
export interface PersistedTrack {
  path: string;
  source: 'local' | 'converted' | 'netease';
}

// ---------------------------------------------------------------------------
// Lyrics
// ---------------------------------------------------------------------------

/** A single word inside a karaoke (word-by-word) lyric line. */
export interface Word {
  /** Start time in seconds (relative to track start). */
  time: number;
  /** End time in seconds. */
  endTime: number;
  /** The word text. */
  text: string;
}

/** A lyric line. May carry word-by-word timing for karaoke effects (TTML). */
export interface LyricLine {
  /** Start time in seconds. */
  time: number;
  /** End time in seconds (next line's start, or track duration for last). */
  endTime: number;
  /** The line text (plain). */
  text: string;
  /** Optional word-by-word timing. Present for TTML/QRC/YRC/KRC. */
  words?: Word[];
  /** True if this line is an instrumental gap (no words). */
  instrumental?: boolean;
  /** Optional translation (e.g. Netease tlyric). */
  translation?: string;
}

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

/** A 5-color theme extracted from cover art (optionally AI-enhanced). */
export interface Theme {
  /** Primary accent color (most saturated). */
  primary: string;
  /** Secondary accent (next most saturated). */
  secondary: string;
  /** Background color (darkest). */
  background: string;
  /** Text color (lightest, high contrast vs background). */
  text: string;
  /** Extra accent (complementary). */
  accent: string;
  /** Optional shader tuning parameters (Fume mode). */
  shaderParams?: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Audio analyser
// ---------------------------------------------------------------------------

/** 32 frequency bands from the Web Audio AnalyserNode (0..1 normalized). */
export type AudioBands = number[];

// ---------------------------------------------------------------------------
// Visualizer
// ---------------------------------------------------------------------------

export type VisualizerMode = 'classic' | 'cadenza' | 'fume' | 'monet';

/** Props every visualizer mode receives. Mirrors Folia's
 *  VisualizerSharedProps (trimmed to fields we actually use). */
export interface VisualizerSharedProps {
  /** Current playback time in seconds. */
  currentTime: number;
  /** Index of the current lyric line (-1 if none / before first). */
  currentLineIndex: number;
  /** All lyric lines. */
  lines: LyricLine[];
  /** Resolved theme (cover-extracted or AI-generated). */
  theme: Theme | null;
  /** Smoothed audio power 0..1 (overall loudness). */
  audioPower: number;
  /** 32 frequency bands 0..1. */
  audioBands: AudioBands;
  /** Cover URL (data URL or http URL) — null if missing. */
  coverUrl: string | null;
  /** Track title (for display). */
  title: string;
  /** Track artist (for display). */
  artist?: string;
}

/** Registry entry produced by `defineVisualizer`. */
export interface VisualizerRegistryEntry {
  /** Unique mode id. */
  id: VisualizerMode;
  /** i18n key for the display label (e.g. 'player.visualizerClassic'). */
  labelKey: string;
  /** React component rendering the visualizer. */
  component: React.ComponentType<VisualizerSharedProps>;
}
