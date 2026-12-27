import { create } from 'zustand';

// src/store/useModulePrefs.ts
// User-level module preferences. Disabling a module hides it from the
// sidebar, home grid and command palette without unregistering it, so
// re-enabling is instant. Persisted to localStorage.

const KEY = 'nexus-disabled-modules';

/** Modules that must stay reachable so the manager itself never disappears. */
const PROTECTED = new Set(['plugins-center']);

const load = (): string[] => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
};

const persist = (ids: string[]): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    // Swallow: storage may be unavailable.
  }
};

export interface ModulePrefsState {
  disabled: string[];
  toggle: (id: string) => void;
  enable: (id: string) => void;
  disable: (id: string) => void;
  isEnabled: (id: string) => boolean;
}

export const useModulePrefs = create<ModulePrefsState>((set, get) => ({
  disabled: load(),
  toggle: (id) => {
    if (PROTECTED.has(id)) return;
    const cur = get().disabled;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    persist(next);
    set({ disabled: next });
  },
  enable: (id) => {
    const next = get().disabled.filter((x) => x !== id);
    persist(next);
    set({ disabled: next });
  },
  disable: (id) => {
    if (PROTECTED.has(id)) return;
    const cur = get().disabled;
    if (cur.includes(id)) return;
    const next = [...cur, id];
    persist(next);
    set({ disabled: next });
  },
  isEnabled: (id) => !get().disabled.includes(id),
}));
