import { create } from 'zustand';

// src/store/useSidebar.ts
// Sidebar state — multi-open groups.
//
//   collapsed       — 56px icon rail vs 240px expanded rail (persisted)
//   expandedGroupIds— set of open super-group ids (multiple groups can stay
//                     open at once; persisted across launches)
//   query           — live filter for the sidebar search box
//
// Unlike the old single-group accordion, opening one group never collapses
// the others, and navigating to a module expands its group without closing
// groups the user already opened.

export interface SidebarState {
  collapsed: boolean;
  query: string;
  expandedGroupIds: string[];
  toggleCollapsed: () => void;
  setCollapsed: (c: boolean) => void;
  setQuery: (q: string) => void;
  toggleGroup: (id: string) => void;
  /** Ensure `id` is open without closing other open groups. */
  expandGroup: (id: string) => void;
  setExpandedGroups: (ids: string[]) => void;
  expandAll: (ids: string[]) => void;
  collapseAll: () => void;
}

const COLLAPSE_KEY = 'nexus-sidebar-collapsed';
const LEGACY_GROUP_KEY = 'nexus-sidebar-group';
const GROUPS_KEY = 'nexus-sidebar-groups-v2';

const loadCollapsed = (): boolean => {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(COLLAPSE_KEY)
        : null;
    return raw === '1';
  } catch {
    return false;
  }
};

const persistCollapsed = (c: boolean): void => {
  try {
    localStorage.setItem(COLLAPSE_KEY, c ? '1' : '0');
  } catch {
    // Swallow: storage may be unavailable.
  }
};

const loadGroups = (): string[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(GROUPS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
    }
    // One-time migration from the old single-group key.
    const legacy = localStorage.getItem(LEGACY_GROUP_KEY);
    if (legacy) return [legacy];
    return [];
  } catch {
    return [];
  }
};

const persistGroups = (ids: string[]): void => {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(ids));
  } catch {
    // Swallow.
  }
};

export const useSidebar = create<SidebarState>((set) => ({
  collapsed: loadCollapsed(),
  query: '',
  expandedGroupIds: loadGroups(),
  toggleCollapsed: () =>
    set((s) => {
      const next = !s.collapsed;
      persistCollapsed(next);
      // Clear the query when collapsing — the search box is hidden in
      // icon-only mode, and a stale filter would silently hide modules.
      return { collapsed: next, query: next ? '' : s.query };
    }),
  setCollapsed: (c) => {
    persistCollapsed(c);
    set({ collapsed: c, query: '' });
  },
  setQuery: (q) => set({ query: q }),
  toggleGroup: (id) =>
    set((s) => {
      const next = s.expandedGroupIds.includes(id)
        ? s.expandedGroupIds.filter((g) => g !== id)
        : [...s.expandedGroupIds, id];
      persistGroups(next);
      return { expandedGroupIds: next };
    }),
  expandGroup: (id) =>
    set((s) => {
      if (s.expandedGroupIds.includes(id)) return {};
      const next = [...s.expandedGroupIds, id];
      persistGroups(next);
      return { expandedGroupIds: next };
    }),
  setExpandedGroups: (ids) => {
    const next = Array.from(new Set(ids));
    persistGroups(next);
    set({ expandedGroupIds: next });
  },
  expandAll: (ids) => {
    const next = Array.from(new Set(ids));
    persistGroups(next);
    set({ expandedGroupIds: next });
  },
  collapseAll: () => {
    persistGroups([]);
    set({ expandedGroupIds: [] });
  },
}));