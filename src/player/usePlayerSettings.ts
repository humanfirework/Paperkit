// src/player/usePlayerSettings.ts
// Persisted player settings: active visualizer mode, lyric display options,
// and the optional AI theme config. Kept separate from usePlayer so the
// playback store stays lean — settings rarely change and don't need to
// trigger audio re-renders.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { VisualizerMode } from './types';
import type { AiThemeConfig } from './theme/aiTheme';

export interface PlayerSettings {
  /** Active visualizer mode in the full-screen stage. */
  visualizerMode: VisualizerMode;
  /** Whether the stage chrome (controls) auto-hides after inactivity. */
  immersiveMode: boolean;
  /** Show lyric translations (tlyric) when available. */
  showTranslation: boolean;
  /** Enable word-by-word karaoke highlight (TTML tracks). */
  wordHighlight: boolean;
  /** Lyric base font size in px (12–24). */
  lyricFontSize: number;

  /** AI theme enhancement config. Disabled by default. */
  aiTheme: AiThemeConfig;

  // Actions
  setVisualizerMode: (m: VisualizerMode) => void;
  setImmersiveMode: (v: boolean) => void;
  setShowTranslation: (v: boolean) => void;
  setWordHighlight: (v: boolean) => void;
  setLyricFontSize: (n: number) => void;
  setAiTheme: (cfg: Partial<AiThemeConfig>) => void;
}

export const usePlayerSettings = create<PlayerSettings>()(
  persist(
    (set) => ({
      visualizerMode: 'classic',
      immersiveMode: true,
      showTranslation: true,
      wordHighlight: true,
      lyricFontSize: 16,

      aiTheme: {
        enabled: false,
        provider: 'openai',
        apiKey: '',
        model: 'gpt-4o-mini',
      },

      setVisualizerMode: (m) => set({ visualizerMode: m }),
      setImmersiveMode: (v) => set({ immersiveMode: v }),
      setShowTranslation: (v) => set({ showTranslation: v }),
      setWordHighlight: (v) => set({ wordHighlight: v }),
      setLyricFontSize: (n) =>
        set({ lyricFontSize: Math.min(24, Math.max(12, Math.round(n))) }),
      setAiTheme: (cfg) =>
        set((s) => ({ aiTheme: { ...s.aiTheme, ...cfg } })),
    }),
    {
      name: 'mediaforge-player-settings',
    },
  ),
);
