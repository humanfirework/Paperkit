import { create } from 'zustand';
import { Copy, Search, Sparkles } from 'lucide-react';
import { matchCommand } from './fuzzyMatch';
import { getAllCommands } from './commandRegistry';
import { getInlineActions } from './inlineActions';
import { getQuicklinkCommands } from './quicklinks';
import type { CommandMatch, CommandSecondaryAction } from './types';
import { open as shellOpen } from '@tauri-apps/plugin-shell';
import i18n from '../i18n/config';
import { useNavigation } from '../store/useNavigation';

// src/command-palette/useCommandPalette.ts
// Zustand store powering the Launcher overlay. Owns open/close state, the
// live query, the active (highlighted) index, the recomputed match list, the
// query-history navigation (Ctrl+↑/↓), and the Tab-key Action Panel state.
//
// Frecency boosting: every executed command records both a timestamp and a
// usage count, persisted to localStorage. The score blends Mozilla-style
// frecency (40% frequency on a log scale + 60% recency with a 24h half-life)
// so the most-used-and-recent commands bubble to the top — mirroring uTools /
// Raycast behaviour where the last executed item stays sticky.

export interface CommandPaletteState {
  isOpen: boolean;
  query: string;
  activeIndex: number;
  matches: CommandMatch[];
  /** When non-null, the Action Panel (secondary actions) is open for the active match. */
  actionPanel: {
    actions: CommandSecondaryAction[];
    activeIndex: number;
  } | null;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setQuery: (q: string) => void;
  /** Recompute matches for a given query and write them into the store.
   *  Called by the CommandPalette component inside a useDeferredValue +
   *  useEffect pipeline so typing stays responsive even with 500+ commands.
   *  `setQuery` no longer computes matches synchronously — it only updates
   *  the query string + resets activeIndex; the component is responsible
   *  for calling refreshMatches() with the deferred query. */
  refreshMatches: (q: string) => void;
  setActiveIndex: (i: number) => void;
  /** Move the active index by a delta, clamping to the match list bounds. */
  moveActive: (delta: number) => void;
  /** Jump the active index to the first / last match (Home / End). */
  jumpToEdge: (edge: 'first' | 'last') => void;
  /** Move the active index by a page (PageUp / PageDown, ~7 items). */
  movePage: (delta: number) => void;
  /** Execute the action behind the active match, then close. */
  executeActive: () => void;
  // --- Action Panel (Tab) ---
  /** Open the Action Panel for the current active match (if it has actions). */
  openActionPanel: () => void;
  /** Close the Action Panel without executing (Shift+Tab / Escape). */
  closeActionPanel: () => void;
  /** Move the Action Panel selection by a delta. */
  moveActionPanel: (delta: number) => void;
  /** Execute the Action Panel entry currently highlighted, then close. */
  executeActionPanel: () => void;
  // --- Query history (Ctrl+↑ / Ctrl+↓) ---
  /** Walk backward / forward through previously executed queries. */
  navigateHistory: (direction: 'back' | 'forward') => void;
}

const GROUP_ORDER: Record<CommandMatch['group'], number> = {
  inline: -1,
  quicklink: 0,
  module: 1,
  recent: 2,
  settings: 3,
  player: 4,
  action: 5,
};

const MAX_MATCHES = 500;
const MAX_HISTORY = 50;
const PAGE_SIZE = 7;
const RECENT_KEY_V2 = 'nexus-launcher-recent-v2';
const RECENT_KEY_V1 = 'nexus-launcher-recent';
const HISTORY_KEY = 'nexus-launcher-history';

// Frecency tuning constants — see frecencyBonus() for the formula.
const FREQ_CAP = 50;          // Cap usage count at 50 for scoring (log scale).
const HALF_LIFE_HOURS = 24;   // Recency half-life: usage decays 50% per day.
const FREQ_WEIGHT = 3;        // Frequency contribution multiplier.
const RECENCY_WEIGHT = 20;    // Recency contribution multiplier (peak, at age 0).

// --- Frecency tracking (module-level so computeMatches can read it) ---
// Each entry stores both the last-used timestamp and a usage count, so we can
// score by Mozilla frecency (frequency × recency) instead of recency alone.
interface RecentEntry {
  lastUsed: number;
  count: number;
}
const recentUses = new Map<string, RecentEntry>();

try {
  const rawV2 = typeof localStorage !== 'undefined' ? localStorage.getItem(RECENT_KEY_V2) : null;
  if (rawV2) {
    const obj = JSON.parse(rawV2) as Record<string, RecentEntry>;
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v.lastUsed === 'number') {
        recentUses.set(k, {
          lastUsed: v.lastUsed,
          count: typeof v.count === 'number' ? v.count : 1,
        });
      }
    }
  } else {
    // One-time migration from v1 (which stored only timestamps): treat each
    // v1 entry as a single past use. Once written to v2, v1 is purged.
    const rawV1 = typeof localStorage !== 'undefined' ? localStorage.getItem(RECENT_KEY_V1) : null;
    if (rawV1) {
      const obj = JSON.parse(rawV1) as Record<string, number>;
      for (const [k, ts] of Object.entries(obj)) {
        if (typeof ts === 'number') recentUses.set(k, { lastUsed: ts, count: 1 });
      }
    }
  }
} catch {
  // Swallow: storage may be unavailable (sandbox / private mode).
}

const recordUse = (id: string): void => {
  const existing = recentUses.get(id);
  const next: RecentEntry = {
    lastUsed: Date.now(),
    count: existing ? existing.count + 1 : 1,
  };
  recentUses.set(id, next);
  try {
    const obj: Record<string, RecentEntry> = {};
    // Keep only the last 200 entries (by lastUsed) to avoid unbounded growth.
    const entries = [...recentUses.entries()]
      .sort((a, b) => b[1].lastUsed - a[1].lastUsed)
      .slice(0, 200);
    for (const [k, v] of entries) obj[k] = v;
    localStorage.setItem(RECENT_KEY_V2, JSON.stringify(obj));
    // Purge the v1 key so we don't re-migrate on every boot.
    localStorage.removeItem(RECENT_KEY_V1);
  } catch {
    // Swallow: storage may be unavailable.
  }
};

/**
 * Mozilla-style frecency score for a command id. Blends two components:
 *   • Frequency (40% weight, log2 scale, capped at FREQ_CAP uses):
 *       log2(1 + min(count, 50)) * 3   →   0..~17 for 50 uses
 *   • Recency (60% weight, exponential decay with 24h half-life):
 *       0.5 ^ (ageHours / 24) * 20     →   0..20, halving every day
 *
 * Total range is 0..~37, deliberately smaller than the fuzzy-match ceiling
 * (~80) so a strong textual match still wins over a merely-recent one. The
 * shape mirrors Mozilla Places frecency and Slack's Quick Switcher ranking.
 */
const frecencyBonus = (id: string): number => {
  const entry = recentUses.get(id);
  if (!entry) return 0;
  const freq = Math.log2(1 + Math.min(entry.count, FREQ_CAP)) * FREQ_WEIGHT;
  const ageHours = (Date.now() - entry.lastUsed) / (60 * 60 * 1000);
  const decay = Math.pow(0.5, ageHours / HALF_LIFE_HOURS);
  const recency = decay * RECENCY_WEIGHT;
  return freq + recency;
};

// --- Query history ---
// Stored newest-first; the cursor points at the current entry, with -1
// meaning "user is typing a fresh query, not yet walking history".
const queryHistory: string[] = [];
let historyCursor = -1;

// Tracks the query for which `matches` was last recomputed. The CommandPalette
// component drives match recomputation through a useDeferredValue + useEffect
// pipeline so typing stays at 60fps even with 500+ commands. That means
// `setQuery` updates the query string synchronously but `matches` lags behind
// until React flushes the deferred value. If the user hits Enter before the
// flush, `executeActive` would read stale matches and run the wrong command.
// `lastRefreshedQuery` lets executeActive detect the race and synchronously
// recompute for the current query before executing — closing the race without
// giving up the typing-performance benefit.
let lastRefreshedQuery = '';

try {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(HISTORY_KEY) : null;
  if (raw) {
    const arr = JSON.parse(raw) as string[];
    if (Array.isArray(arr)) {
      for (const q of arr) {
        if (typeof q === 'string') queryHistory.push(q);
      }
    }
  }
} catch {
  // Swallow: storage may be unavailable.
}

const recordQuery = (q: string): void => {
  const trimmed = q.trim();
  if (!trimmed) return;
  // Deduplicate: drop identical entries, then prepend.
  const idx = queryHistory.indexOf(trimmed);
  if (idx >= 0) queryHistory.splice(idx, 1);
  queryHistory.unshift(trimmed);
  if (queryHistory.length > MAX_HISTORY) queryHistory.length = MAX_HISTORY;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(queryHistory));
  } catch {
    // Swallow: storage may be unavailable.
  }
};

/** Build Raycast-style fallback commands for a query that matched nothing.
 *  These surface only when the registry + inline + quicklink lists are all
 *  empty, giving the user a productive next action instead of a dead end.
 *
 *  Mirrors Raycast's "No results" fallback: AI Quick Search, web search,
 *  and copy-as-text. We intentionally reuse the existing `action` group
 *  rather than introducing a new `fallback` group so the existing
 *  GROUP_LABEL_KEY / GROUP_ORDER maps stay 1:1 and no other file needs
 *  changes. */
const buildFallbackCommands = (query: string): CommandMatch[] => {
  const q = query.trim();
  if (!q) return [];
  const fallbacks: CommandMatch[] = [
    {
      // "Ask AI about <query>" — routes into the AI assistant module with
      // the query pre-filled as the prompt. The module entry lives at
      // src/modules/ai-assistant; we activate it and let the page pick up
      // the pending query from a transient store or its own state.
      id: `fallback:ai:${q}`,
      group: 'action',
      label: i18n.t('commandPalette.fallbackAI', { query: q }),
      hint: i18n.t('commandPalette.fallbackAIHint'),
      icon: Sparkles,
      action: () => {
        try {
          // Stash the prompt where AiAssistantPage can read it on mount.
          // Using sessionStorage keeps it scoped to this launcher session
          // and auto-clears when the window closes — no global pollution.
          sessionStorage.setItem('paperkit:ai:pending-prompt', q);
        } catch {
          // sessionStorage may be unavailable; the AI page still opens.
        }
        useNavigation.getState().setActiveModule('ai-assistant');
      },
    },
    {
      id: `fallback:search:${q}`,
      group: 'action',
      label: i18n.t('commandPalette.fallbackSearch', { query: q }),
      hint: i18n.t('commandPalette.fallbackSearchHint'),
      icon: Search,
      action: async () => {
        const url = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
        try {
          await shellOpen(url);
        } catch {
          // Outside Tauri (browser dev) shellOpen rejects; fall back to a
          // normal window.open so the action never silently fails.
          if (typeof window !== 'undefined') window.open(url, '_blank');
        }
      },
    },
    {
      id: `fallback:copy:${q}`,
      group: 'action',
      label: i18n.t('commandPalette.fallbackCopy', { query: q.length > 24 ? `${q.slice(0, 24)}…` : q }),
      hint: i18n.t('commandPalette.fallbackCopyHint'),
      icon: Copy,
      action: async () => {
        try {
          await navigator.clipboard.writeText(q);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.warn('[fallback] clipboard write failed:', err);
        }
      },
    },
  ];
  return fallbacks;
};

/** Recompute matches for a query, sorted by fuzzy score + frecency bonus, then group order.
 *  Exported so the CommandPalette component can call it inside a useDeferredValue
 *  + useMemo pipeline — keeping typing responsive even with 500+ commands. */
export const computeMatches = (query: string): CommandMatch[] => {
  const all = getAllCommands();
  if (query.trim().length === 0) {
    // Empty query → frecency-ranked first, then stable group/registry order,
    // capped to MAX_MATCHES so the panel never overwhelms.
    return all
      .slice()
      .sort((a, b) => {
        const ba = frecencyBonus(a.id);
        const bb = frecencyBonus(b.id);
        if (bb !== ba) return bb - ba;
        return GROUP_ORDER[a.group] - GROUP_ORDER[b.group];
      })
      .slice(0, MAX_MATCHES);
  }
  // Inline actions are derived directly from the query (calculator, UUID,
  // timestamp, Base64, JSON, color, URL). They always surface above the
  // registry list — mirrors Raycast's behaviour where typing `12*8` shows
  // the result before any matching command.
  const inline = getInlineActions(query);
  // Quicklinks expand `gh <query>` / `g <query>` style triggers into
  // browser-open actions. They surface below inline (concrete derivations
  // win) but above the registry list.
  const quicklinks = getQuicklinkCommands(query);
  const reserved = inline.length + quicklinks.length;
  const scored = all
    .map((cmd) => {
      const { matched, score } = matchCommand(query, cmd.label, cmd.hint, cmd.keywords);
      return { cmd, matched, score: score + frecencyBonus(cmd.id) };
    })
    .filter((r) => r.matched)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return GROUP_ORDER[a.cmd.group] - GROUP_ORDER[b.cmd.group];
    })
    .slice(0, Math.max(0, MAX_MATCHES - reserved))
    .map((r) => r.cmd);
  const combined = [...inline, ...quicklinks, ...scored];
  // Fallback commands surface only when the user typed something but nothing
  // matched — mirrors Raycast's "No results, ask AI / search web" pattern.
  if (combined.length === 0) {
    return buildFallbackCommands(query);
  }
  return combined;
};

export const useCommandPalette = create<CommandPaletteState>((set, get) => ({
  isOpen: false,
  query: '',
  activeIndex: 0,
  matches: computeMatches(''),
  actionPanel: null,

  open: () => {
    historyCursor = -1;
    lastRefreshedQuery = '';
    set({
      isOpen: true,
      query: '',
      activeIndex: 0,
      actionPanel: null,
      matches: computeMatches(''),
    });
  },

  close: () => set({ isOpen: false, actionPanel: null }),

  toggle: () => {
    if (get().isOpen) {
      set({ isOpen: false, actionPanel: null });
    } else {
      historyCursor = -1;
      lastRefreshedQuery = '';
      set({
        isOpen: true,
        query: '',
        activeIndex: 0,
        actionPanel: null,
        matches: computeMatches(''),
      });
    }
  },

  setQuery: (q) => {
    historyCursor = -1;
    // NOTE: matches are NOT recomputed here. The CommandPalette component
    // reads `query` via useDeferredValue and calls refreshMatches() in a
    // useEffect — letting React 19's concurrent rendering interrupt the
    // match computation so typing stays at 60fps even with 500+ commands
    // and pinyin-aware fuzzy matching. We still reset activeIndex + close
    // the action panel so the user's next Enter hits the first new match.
    set({ query: q, activeIndex: 0, actionPanel: null });
  },

  refreshMatches: (q) => {
    lastRefreshedQuery = q;
    set({ matches: computeMatches(q) });
  },

  setActiveIndex: (i) => set({ activeIndex: i, actionPanel: null }),

  moveActive: (delta) => {
    const { matches, activeIndex } = get();
    if (matches.length === 0) return;
    const next = (activeIndex + delta + matches.length) % matches.length;
    set({ activeIndex: next, actionPanel: null });
  },

  jumpToEdge: (edge) => {
    const { matches } = get();
    if (matches.length === 0) return;
    set({ activeIndex: edge === 'first' ? 0 : matches.length - 1, actionPanel: null });
  },

  movePage: (delta) => {
    const { matches, activeIndex } = get();
    if (matches.length === 0) return;
    const next = Math.max(
      0,
      Math.min(matches.length - 1, activeIndex + delta * PAGE_SIZE),
    );
    set({ activeIndex: next, actionPanel: null });
  },

  executeActive: () => {
    const state = get();
    // Flush the deferred matches: if the user typed then pressed Enter
    // before React flushed the useDeferredValue recompute, synchronously
    // recompute for the current query so Enter hits the right item.
    // Closes the race without giving up the 60fps typing benefit.
    let matches = state.matches;
    let activeIndex = state.activeIndex;
    if (state.query !== lastRefreshedQuery) {
      matches = computeMatches(state.query);
      lastRefreshedQuery = state.query;
      set({ matches, activeIndex: 0 });
      activeIndex = 0;
    }
    const match = matches[activeIndex];
    if (!match) return;
    recordUse(match.id);
    recordQuery(state.query);
    set({ isOpen: false, actionPanel: null });
    void Promise.resolve(match.action()).catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[launcher] action failed:', err);
    });
  },

  openActionPanel: () => {
    const { matches, activeIndex, actionPanel } = get();
    if (actionPanel) return;
    const match = matches[activeIndex];
    if (!match?.actions?.length) return;
    set({ actionPanel: { actions: match.actions, activeIndex: 0 } });
  },

  closeActionPanel: () => {
    if (!get().actionPanel) return;
    set({ actionPanel: null });
  },

  moveActionPanel: (delta) => {
    const { actionPanel } = get();
    if (!actionPanel) return;
    const len = actionPanel.actions.length;
    if (len === 0) return;
    const next = (actionPanel.activeIndex + delta + len) % len;
    set({ actionPanel: { ...actionPanel, activeIndex: next } });
  },

  executeActionPanel: () => {
    const { matches, activeIndex, actionPanel } = get();
    if (!actionPanel) return;
    const secondary = actionPanel.actions[actionPanel.activeIndex];
    if (!secondary) return;
    const match = matches[activeIndex];
    if (match) recordUse(match.id);
    recordQuery(get().query);
    set({ isOpen: false, actionPanel: null });
    void Promise.resolve(secondary.action()).catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[launcher] secondary action failed:', err);
    });
  },

  navigateHistory: (direction) => {
    if (queryHistory.length === 0) return;
    if (direction === 'back') {
      // Walk toward older queries (index grows).
      historyCursor = Math.min(historyCursor + 1, queryHistory.length - 1);
    } else {
      // Walk toward newer queries (index shrinks); -1 means "back to fresh".
      historyCursor = Math.max(historyCursor - 1, -1);
      if (historyCursor === -1) {
        lastRefreshedQuery = '';
        set({ query: '', activeIndex: 0, matches: computeMatches('') });
        return;
      }
    }
    const q = queryHistory[historyCursor] ?? '';
    lastRefreshedQuery = q;
    set({ query: q, activeIndex: 0, matches: computeMatches(q) });
  },
}));
