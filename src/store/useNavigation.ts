import { create } from 'zustand';

// src/store/useNavigation.ts
// Tracks the currently active module, a small recent-files stack shared
// across modules + the command palette, and a recent-modules stack consumed
// by the Sidebar's "Quick access" section. Pinned modules are user-curated
// and persist across sessions alongside recent modules.

export interface NavigationState {
  activeModuleId: string | null;
  recentFiles: string[];
  /** Most-recently-visited module ids (newest first), capped to 5. */
  recentModules: string[];
  /** User-pinned module ids shown in the Quick access section. */
  pinnedModules: string[];
  setActiveModule: (id: string | null) => void;
  addRecent: (path: string) => void;
  clearRecent: () => void;
  togglePin: (id: string) => void;
  isPinned: (id: string) => boolean;
}

const RECENT_FILE_LIMIT = 20;
const RECENT_MODULE_LIMIT = 5;
const PIN_KEY = 'nexus-pinned-modules';
const PIN_MIGRATION_KEY = 'paperkit:pinned-defaults-v1';

/**
 * Modules pinned out of the box: the two signature Paperkit tools (NetEase
 * NCM decryption and Wallpaper Engine MPKG extraction). Users can still
 * unpin them — the one-time migration flag below stops them from coming
 * back after an explicit unpin.
 */
export const DEFAULT_PINNED_MODULES: string[] = ['ncm-decryptor', 'mpkg-extractor'];

const loadPinned = (): string[] => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PIN_KEY) : null;
    let arr: string[] = [];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        arr = parsed.filter((x) => typeof x === 'string');
      }
    }
    if (typeof localStorage !== 'undefined') {
      const migrated = localStorage.getItem(PIN_MIGRATION_KEY) === '1';
      if (!migrated) {
        // First run after this default shipped: keep the user's existing pins
        // and append any missing defaults once.
        for (const id of DEFAULT_PINNED_MODULES) {
          if (!arr.includes(id)) arr.push(id);
        }
        localStorage.setItem(PIN_MIGRATION_KEY, '1');
        persistPinned(arr);
      }
    }
    return arr;
  } catch {
    return [...DEFAULT_PINNED_MODULES];
  }
};

const persistPinned = (ids: string[]): void => {
  try {
    localStorage.setItem(PIN_KEY, JSON.stringify(ids));
  } catch {
    // Swallow: storage may be unavailable.
  }
};

export const useNavigation = create<NavigationState>((set, get) => ({
  activeModuleId: null,
  recentFiles: [],
  recentModules: [],
  pinnedModules: loadPinned(),

  setActiveModule: (id) => {
    if (id === null) {
      set({ activeModuleId: null });
      return;
    }
    const prev = get();
    // Push to recentModules (newest first, dedupe, cap to limit).
    const nextRecent = [id, ...prev.recentModules.filter((m) => m !== id)].slice(
      0,
      RECENT_MODULE_LIMIT,
    );
    set({ activeModuleId: id, recentModules: nextRecent });
  },

  addRecent: (path) => {
    const next = [path, ...get().recentFiles.filter((p) => p !== path)].slice(
      0,
      RECENT_FILE_LIMIT,
    );
    set({ recentFiles: next });
  },

  clearRecent: () => set({ recentFiles: [] }),

  togglePin: (id) => {
    const cur = get().pinnedModules;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    persistPinned(next);
    set({ pinnedModules: next });
  },

  isPinned: (id) => get().pinnedModules.includes(id),
}));
