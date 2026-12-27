import { describe, it, expect } from 'vitest';
import {
  REGISTRY,
  getModule,
  getModulesByCategory,
  getAllModules,
} from '../../src/registry/registry';
import type { ModuleCategory } from '../../src/registry/definition';

// test/unit/registry.test.ts
// Smoke tests for the auto-discovered module registry. Importing the registry
// triggers `import.meta.glob('../modules/*/entry.tsx')` which loads every
// module entry — these tests assert the resulting set is well-formed.

describe('REGISTRY', () => {
  it('is non-empty (modules were auto-discovered)', () => {
    expect(REGISTRY.entries.length).toBeGreaterThan(0);
  });

  it('includes the image-converter module', () => {
    expect(REGISTRY.byId['image-converter']).toBeDefined();
    expect(getModule('image-converter')?.category).toBe('image');
  });

  it('has unique module ids across the whole registry', () => {
    const ids = getAllModules().map((m) => m.id);
    const dedup = new Set(ids);
    expect(dedup.size).toBe(ids.length);
  });

  it('getModulesByCategory("image") returns only image-category modules', () => {
    const imageModules = getModulesByCategory('image' as ModuleCategory);
    expect(imageModules.length).toBeGreaterThan(0);
    for (const mod of imageModules) {
      expect(mod.category).toBe('image');
    }
    // image-converter is the canonical image module — must show up here.
    expect(imageModules.some((m) => m.id === 'image-converter')).toBe(true);
  });

  it('getModule("image-converter") returns the correct module shape', () => {
    const mod = getModule('image-converter');
    expect(mod).toBeDefined();
    expect(mod?.id).toBe('image-converter');
    expect(mod?.title).toBe('图片转换');
    expect(mod?.category).toBe('image');
    expect(Array.isArray(mod?.formats)).toBe(true);
    expect(mod?.formats.length).toBeGreaterThan(0);
    expect(typeof mod?.render).toBe('function');
  });

  it('getModule returns undefined for unknown ids', () => {
    expect(getModule('does-not-exist')).toBeUndefined();
  });

  it('getModulesByCategory returns [] for empty categories', () => {
    // 'player' category has no entry.tsx modules (player is a panel, not a
    // converter module) — the registry should still return an array.
    const playerModules = getModulesByCategory('player' as ModuleCategory);
    expect(Array.isArray(playerModules)).toBe(true);
  });

  it('every module declares non-empty search tags', () => {
    for (const mod of getAllModules()) {
      const tags = mod.metadata?.tags ?? [];
      expect(tags.length, `module "${mod.id}" has no metadata.tags`).toBeGreaterThan(0);
    }
  });
});
