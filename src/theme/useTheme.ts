import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark';

export interface ThemeState {
  mode: ThemeMode;
  accent: string;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (accent: string) => void;
}

/** Reflect current theme state onto <html> dataset + CSS variables. */
const applyTheme = (mode: ThemeMode, accent: string) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.setProperty('--color-accent', accent);
};

const DEFAULT_ACCENT = '#3B6FE0';

export const useTheme = create<ThemeState>()(
  persist(
    (set, get) => ({
      mode: 'dark',
      accent: DEFAULT_ACCENT,
      setMode: (mode) => {
        set({ mode });
        applyTheme(mode, get().accent);
      },
      toggleMode: () => {
        const next: ThemeMode = get().mode === 'light' ? 'dark' : 'light';
        set({ mode: next });
        applyTheme(next, get().accent);
      },
      setAccent: (accent) => {
        set({ accent });
        applyTheme(get().mode, accent);
      },
    }),
    {
      name: 'mediaforge-theme',
      // Apply persisted theme as soon as storage rehydrates.
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.mode, state.accent);
      },
    },
  ),
);

/** Initialise <html> theme attributes once at app boot. Safe to call repeatedly. */
export const initTheme = () => {
  const { mode, accent } = useTheme.getState();
  applyTheme(mode, accent);
};
