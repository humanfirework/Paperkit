import { create } from 'zustand';

// src/store/useSidebar.ts
// Sidebar state. The rail is now an accordion: at most ONE super-group is
// expanded at a time, so the 19 modules never stack into an 800px wall.
//
//   collapsed        — 56px icon rail vs 240px expanded rail (persisted)
//   expandedGroupId  — which super-group is open (`null` = all closed)
//   query            — live filter for the sidebar search box
//
// The group state is persisted so reopening the app restores the last
// section the user was browsing. When the active module changes, the
// Sidebar expands that module's group automatically.

export interface SidebarState {
  collapsed: boolean;
  query: string;
  expandedGroupId: string | null;
  toggleCollapsed: () => void;
  setCollapsed: (c: boolean) => void;
  setQuery: (q: string) => void;
  toggleGroup: (id: string) => void;
  setExpandedGroup: (id: string | null) => void;
}

const COLLAPSE_KEY = 'nexus-sidebar-collapsed';
const GROUP_KEY = 'nexus-sidebar-group';
const DEFAULT_GROUP = 'launcher';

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

const loadGroup = (): string | null => {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(GROUP_KEY)
        : null;
    if (raw === null) return DEFAULT_GROUP;
    if (raw === '') return null;
    return raw;
  } catch {
    return DEFAULT_GROUP;
  }
};

const persistGroup = (id: string | null): void => {
  try {
    localStorage.setItem(GROUP_KEY, id ?? '');
  } catch {
    // Swallow.
  }
};

export const useSidebar = create<SidebarState>((set) => ({
  collapsed: loadCollapsed(),
  query: '',
  expandedGroupId: loadGroup(),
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
      const next = s.expandedGroupId === id ? null : id;
      persistGroup(next);
      return { expandedGroupId: next };
    }),
  setExpandedGroup: (id) => {
    persistGroup(id);
    set({ expandedGroupId: id });
  },
}));
