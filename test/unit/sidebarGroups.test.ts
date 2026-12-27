import { beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/sidebarGroups.test.ts
// Multi-open sidebar groups: opening a group never closes other open groups,
// active-module auto-expansion preserves user state, and choices persist.

const GROUPS_KEY = 'nexus-sidebar-groups-v2';
const LEGACY_KEY = 'nexus-sidebar-group';

async function freshStore() {
  vi.resetModules();
  const mod = await import('../../src/store/useSidebar');
  return mod.useSidebar;
}

describe('useSidebar multi-open groups', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with all groups collapsed for a fresh profile', async () => {
    const useSidebar = await freshStore();
    expect(useSidebar.getState().expandedGroupIds).toEqual([]);
  });

  it('keeps multiple groups open simultaneously', async () => {
    const useSidebar = await freshStore();
    useSidebar.getState().toggleGroup('media');
    useSidebar.getState().toggleGroup('documents');
    useSidebar.getState().toggleGroup('dev');
    expect(useSidebar.getState().expandedGroupIds).toEqual(['media', 'documents', 'dev']);

    // Closing one leaves the others open.
    useSidebar.getState().toggleGroup('documents');
    expect(useSidebar.getState().expandedGroupIds).toEqual(['media', 'dev']);
    expect(JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '[]')).toEqual(['media', 'dev']);
  });

  it('expandGroup adds without removing and is idempotent', async () => {
    const useSidebar = await freshStore();
    useSidebar.getState().expandGroup('texts');
    useSidebar.getState().expandGroup('calculations');
    useSidebar.getState().expandGroup('texts');
    expect(useSidebar.getState().expandedGroupIds).toEqual(['texts', 'calculations']);
  });

  it('expands all and collapses all', async () => {
    const useSidebar = await freshStore();
    useSidebar.getState().expandAll(['media', 'tools']);
    expect(useSidebar.getState().expandedGroupIds).toEqual(['media', 'tools']);
    useSidebar.getState().collapseAll();
    expect(useSidebar.getState().expandedGroupIds).toEqual([]);
    expect(localStorage.getItem(GROUPS_KEY)).toBe('[]');
  });

  it('migrates the legacy single-group key once', async () => {
    localStorage.setItem(LEGACY_KEY, 'documents');
    const useSidebar = await freshStore();
    expect(useSidebar.getState().expandedGroupIds).toEqual(['documents']);
  });
});