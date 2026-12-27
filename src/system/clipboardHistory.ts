import { create } from 'zustand';

// src/system/clipboardHistory.ts
// Clipboard history store. Mirrors the Rust `ClipboardHistory` state held in
// `system::ClipboardHistory` (Mutex<Vec<ClipboardEntry>>). The frontend polls
// via `invoke('clipboard_history_list')` whenever the popup opens, then keeps
// the snapshot in this store for synchronous rendering.
//
// Why poll on open rather than subscribe to events: the Rust watcher pushes
// into the Mutex on a 500ms timer; emitting a per-push event would add IPC
// chatter for negligible latency gain. Pull-on-open keeps the surface simple.

export interface ClipboardEntry {
  id: number;
  text: string;
  timestamp_ms: number;
  kind: string;
}

export interface ClipboardHistoryState {
  isOpen: boolean;
  entries: ClipboardEntry[];
  query: string;
  activeIndex: number;
  loading: boolean;
  lastError: string | null;
  open: () => Promise<void>;
  close: () => void;
  toggle: () => Promise<void>;
  refresh: () => Promise<void>;
  clear: () => Promise<void>;
  setQuery: (q: string) => void;
  setActiveIndex: (i: number) => void;
  moveActive: (delta: number) => void;
  /** Filtered entries derived from query + entries. */
  filtered: () => ClipboardEntry[];
}

const isTauri = (): boolean =>
  typeof window !== 'undefined' &&
  Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ ??
      (window as unknown as { __TAURI__?: unknown }).__TAURI__,
  );

const safeInvoke = async <T,>(cmd: string, args?: Record<string, unknown>): Promise<T | null> => {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return (await invoke(cmd, args)) as T;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[clipboardHistory] invoke ${cmd} failed:`, err);
    return null;
  }
};

export const useClipboardHistory = create<ClipboardHistoryState>((set, get) => ({
  isOpen: false,
  entries: [],
  query: '',
  activeIndex: 0,
  loading: false,
  lastError: null,

  open: async () => {
    set({ isOpen: true, query: '', activeIndex: 0 });
    await get().refresh();
  },

  close: () => set({ isOpen: false }),

  toggle: async () => {
    if (get().isOpen) {
      set({ isOpen: false });
    } else {
      await get().open();
    }
  },

  refresh: async () => {
    set({ loading: true, lastError: null });
    const list = await safeInvoke<ClipboardEntry[]>('clipboard_history_list');
    if (list === null) {
      // Non-Tauri environment or invoke failed — keep entries as-is.
      set({ loading: false });
      return;
    }
    // Newest first — the Rust side pushes to the end, so reverse for display.
    const sorted = [...list].sort((a, b) => b.timestamp_ms - a.timestamp_ms);
    set({ entries: sorted, loading: false, activeIndex: 0 });
  },

  clear: async () => {
    await safeInvoke('clipboard_history_clear');
    set({ entries: [], activeIndex: 0 });
  },

  setQuery: (q) => set({ query: q, activeIndex: 0 }),

  setActiveIndex: (i) => set({ activeIndex: i }),

  moveActive: (delta) => {
    const { filtered, activeIndex } = get();
    const items = filtered();
    if (items.length === 0) return;
    const next = (activeIndex + delta + items.length) % items.length;
    set({ activeIndex: next });
  },

  filtered: () => {
    const { entries, query } = get();
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.text.toLowerCase().includes(q));
  },
}));

/** Write text to the OS clipboard. Works in browser + Tauri webview. */
export const writeClipboard = async (text: string): Promise<boolean> => {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[clipboardHistory] navigator.clipboard.writeText failed:', err);
    return false;
  }
};
