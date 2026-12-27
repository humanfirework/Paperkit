import { create } from 'zustand';
import { load as loadTauriStore } from '@tauri-apps/plugin-store';
import i18n from '../i18n/config';

// src/settings/useSettings.ts
// Zustand store for the Settings center. Owns modal open/close + active tab
// plus all persisted preferences (language / quality / overwrite strategy /
// parallel jobs / paths). Persistence uses @tauri-apps/plugin-store under
// the file name "settings.json" — when the Tauri runtime is unavailable
// (e.g. running in a plain browser / sandbox), load/save fall back to a
// no-op so dev mode keeps working.
//
// Language changes propagate to i18next immediately via setLanguage →
// i18n.changeLanguage so the next render picks up the new locale.

export type SettingsTab =
  | 'general'
  | 'appearance'
  | 'conversion'
  | 'paths'
  | 'about';

export type Language = 'zh' | 'en';

export type OverwriteStrategy = 'rename' | 'overwrite' | 'skip';

export interface SettingsState {
  // ----- Modal UI state -----
  isOpen: boolean;
  activeTab: SettingsTab;

  // ----- Persisted preferences -----
  language: Language;
  /** True = restore the last active module on launch. */
  restoreLastModule: boolean;
  defaultOutputDir: string;
  defaultQuality: number; // 50-100
  overwriteStrategy: OverwriteStrategy;
  parallelJobs: number; // 1-8
  ffmpegPath: string;
  tempDir: string;
  /** UI font size in px. */
  fontSize: number; // 12-18

  // ----- Modal actions -----
  open: (tab?: SettingsTab) => void;
  close: () => void;
  setTab: (tab: SettingsTab) => void;

  // ----- Preference setters (each persists after update) -----
  setLanguage: (v: Language) => void;
  setRestoreLastModule: (v: boolean) => void;
  setDefaultOutputDir: (v: string) => void;
  setDefaultQuality: (v: number) => void;
  setOverwriteStrategy: (v: OverwriteStrategy) => void;
  setParallelJobs: (v: number) => void;
  setFfmpegPath: (v: string) => void;
  setTempDir: (v: string) => void;
  setFontSize: (v: number) => void;

  // ----- Persistence -----
  loadFromStore: () => Promise<void>;
  saveToStore: () => Promise<void>;
}

const STORE_FILE = 'settings.json';
const STORE_KEY = 'preferences';

/** True when the Tauri runtime is available (i.e. running inside the app). */
const isTauriAvailable = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ ??
      (window as unknown as { __TAURI__?: unknown }).__TAURI__,
  );
};

const DEFAULTS = {
  language: 'zh' as Language,
  restoreLastModule: true,
  defaultOutputDir: '',
  defaultQuality: 80,
  overwriteStrategy: 'rename' as OverwriteStrategy,
  parallelJobs: 2,
  ffmpegPath: 'ffmpeg',
  tempDir: '',
  fontSize: 14,
};

/** In-memory snapshot used when the Tauri store is unavailable. */
let memoryFallback: Partial<typeof DEFAULTS> = {};

const readPersisted = async (): Promise<Partial<typeof DEFAULTS>> => {
  if (!isTauriAvailable()) return memoryFallback;
  try {
    const store = await loadTauriStore(STORE_FILE, { autoSave: false });
    const val = await store.get<Partial<typeof DEFAULTS>>(STORE_KEY);
    return val ?? {};
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[settings] load failed, falling back to defaults:', err);
    return {};
  }
};

const writePersisted = async (snapshot: typeof DEFAULTS): Promise<void> => {
  if (!isTauriAvailable()) {
    memoryFallback = snapshot;
    return;
  }
  try {
    const store = await loadTauriStore(STORE_FILE, { autoSave: false });
    await store.set(STORE_KEY, snapshot);
    await store.save();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[settings] save failed:', err);
  }
};

const buildSnapshot = (s: SettingsState): typeof DEFAULTS => ({
  language: s.language,
  restoreLastModule: s.restoreLastModule,
  defaultOutputDir: s.defaultOutputDir,
  defaultQuality: s.defaultQuality,
  overwriteStrategy: s.overwriteStrategy,
  parallelJobs: s.parallelJobs,
  ffmpegPath: s.ffmpegPath,
  tempDir: s.tempDir,
  fontSize: s.fontSize,
});

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/** Push the current language into i18next (idempotent + safe pre-init). */
const syncI18n = (lang: Language) => {
  if (i18n.isInitialized) {
    void i18n.changeLanguage(lang);
  } else {
    i18n.on('initialized', () => {
      void i18n.changeLanguage(lang);
    });
  }
};

export const useSettings = create<SettingsState>((set, get) => ({
  isOpen: false,
  activeTab: 'general',

  ...DEFAULTS,

  open: (tab) =>
    set({ isOpen: true, activeTab: tab ?? get().activeTab }),
  close: () => set({ isOpen: false }),
  setTab: (tab) => set({ activeTab: tab }),

  setLanguage: (v) => {
    set({ language: v });
    syncI18n(v);
    void get().saveToStore();
  },
  setRestoreLastModule: (v) => {
    set({ restoreLastModule: v });
    void get().saveToStore();
  },
  setDefaultOutputDir: (v) => {
    set({ defaultOutputDir: v });
    void get().saveToStore();
  },
  setDefaultQuality: (v) => {
    set({ defaultQuality: clamp(Math.round(v), 50, 100) });
    void get().saveToStore();
  },
  setOverwriteStrategy: (v) => {
    set({ overwriteStrategy: v });
    void get().saveToStore();
  },
  setParallelJobs: (v) => {
    set({ parallelJobs: clamp(Math.round(v), 1, 4) });
    void get().saveToStore();
  },
  setFfmpegPath: (v) => {
    set({ ffmpegPath: v });
    void get().saveToStore();
  },
  setTempDir: (v) => {
    set({ tempDir: v });
    void get().saveToStore();
  },
  setFontSize: (v) => {
    set({ fontSize: clamp(Math.round(v), 12, 18) });
    void get().saveToStore();
  },

  loadFromStore: async () => {
    const persisted = await readPersisted();
    set({ ...DEFAULTS, ...persisted });
    syncI18n((persisted.language ?? DEFAULTS.language));
  },

  saveToStore: async () => {
    schedulePersist();
  },
}));

// Debounce disk writes so dragging sliders (quality / font size / parallel jobs)
// updates React state immediately while coalescing IPC + file saves into one
// write after 250ms of quiet. Writes are serialized so saves never overlap.
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const snapshot = buildSnapshot(useSettings.getState());
    persistChain = persistChain
      .catch(() => undefined)
      .then(() => writePersisted(snapshot));
  }, 250);
}
