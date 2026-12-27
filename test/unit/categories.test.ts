import { describe, expect, it } from 'vitest';
import { getAllModules, REGISTRY } from '../../src/registry/registry';
import { SUPER_GROUPS, superGroupForCategory, categoryColor } from '../../src/registry/categoryStyle';
import type { ModuleCategory } from '../../src/registry/definition';

// test/unit/categories.test.ts
// Guards the v2.0.6 navigation taxonomy: every discoverable module must have
// a clear, non-overlapping home so users can find tools without guessing.

describe('navigation taxonomy (v2.0.6)', () => {
  it('gives every module (except fixed AI assistant) exactly one super-group', () => {
    const all = getAllModules();
    expect(all.length).toBeGreaterThanOrEqual(37);
    const seenCats = new Set<ModuleCategory>();
    for (const group of SUPER_GROUPS) {
      for (const cat of group.categories) {
        expect(seenCats.has(cat), `category ${cat} appears in two super-groups`).toBe(false);
        seenCats.add(cat);
      }
    }
    for (const mod of all) {
      if (mod.id === 'ai-assistant') continue;
      const group = superGroupForCategory(mod.category);
      expect(group, `module ${mod.id} (${mod.category}) has no super-group`).toBeDefined();
    }
  });

  it('has no orphan ModuleCategory values in registry.byCategory', () => {
    for (const mod of getAllModules()) {
      expect(REGISTRY.byCategory[mod.category]).toBeDefined();
      expect(REGISTRY.byCategory[mod.category].some((m) => m.id === mod.id)).toBe(true);
    }
  });

  it('places re-categorised tools in their expected buckets', () => {
    const expectCat = (id: string, cat: ModuleCategory) => {
      expect(REGISTRY.byId[id]?.category, `${id} should be in ${cat}`).toBe(cat);
    };
    // Images (colour extractor belongs with image tools, not generic utility).
    expectCat('image-converter', 'image');
    expectCat('image-compressor', 'image');
    expectCat('image-grid', 'image');
    expectCat('gif-studio', 'image');
    expectCat('color-extractor', 'image');
    // PDF separated from generic office documents.
    for (const id of ['pdf-tools', 'pdf-to-word', 'pdf-to-excel', 'pdf-to-images', 'pdf-to-markdown']) {
      expectCat(id, 'pdf');
    }
    expectCat('docs', 'document');
    expectCat('sheets', 'document');
    // Encoding & security.
    expectCat('base64-converter', 'encode');
    expectCat('hash-tools', 'encode');
    expectCat('password-generator', 'encode');
    // Developer tools.
    expectCat('base-converter', 'developer');
    expectCat('timestamp-tools', 'developer');
    expectCat('jwt-decoder', 'developer');
    // Text & regex.
    expectCat('text-tools', 'text');
    expectCat('text-diff', 'text');
    expectCat('regex-tester', 'text');
    expectCat('subtitle-converter', 'text');
    // Calculation & everyday utilities / archives.
    expectCat('unit-converter', 'calc');
    expectCat('date-calculator', 'calc');
    expectCat('screenshot', 'utility');
    expectCat('qr-tools', 'utility');
    expectCat('archive', 'archive');
  });

  it('every category used by a non-empty sub-group has colour tokens and labels', () => {
    for (const group of SUPER_GROUPS) {
      expect(group.labelKey.startsWith('nav.')).toBe(true);
      for (const cat of group.categories) {
        const c = categoryColor(cat);
        expect(c.fg).toBeTruthy();
        expect(c.soft).toBeTruthy();
      }
    }
  });
});