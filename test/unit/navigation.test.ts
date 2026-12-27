import { describe, it, expect, beforeEach, vi } from 'vitest';

// test/unit/navigation.test.ts
// Pinned-module defaults: NCM 解密 and MPKG 提取 start pinned, existing user
// pins are preserved during the one-time migration, and an explicit unpin is
// never undone.

const PIN_KEY = 'nexus-pinned-modules';
const MIGRATION_KEY = 'paperkit:pinned-defaults-v1';

async function freshStore() {
  vi.resetModules();
  const mod = await import('../../src/store/useNavigation');
  return mod;
}

describe('navigation pinned defaults', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('pins NCM 解密 and MPKG 提取 for a fresh profile', async () => {
    const { useNavigation, DEFAULT_PINNED_MODULES } = await freshStore();
    expect(DEFAULT_PINNED_MODULES).toEqual(['ncm-decryptor', 'mpkg-extractor']);
    expect(useNavigation.getState().pinnedModules).toEqual([
      'ncm-decryptor',
      'mpkg-extractor',
    ]);
    expect(localStorage.getItem(MIGRATION_KEY)).toBe('1');
    expect(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')).toEqual([
      'ncm-decryptor',
      'mpkg-extractor',
    ]);
  });

  it('merges defaults into pre-existing pins once without losing user pins', async () => {
    localStorage.setItem(PIN_KEY, JSON.stringify(['ncm-decryptor', 'image-converter']));
    const { useNavigation } = await freshStore();
    const pins = useNavigation.getState().pinnedModules;
    expect(pins).toContain('image-converter');
    expect(pins).toContain('ncm-decryptor');
    expect(pins).toContain('mpkg-extractor');
    // No duplicate NCM entry.
    expect(pins.filter((id) => id === 'ncm-decryptor')).toHaveLength(1);
  });

  it('respects an explicit unpin after migration', async () => {
    localStorage.setItem(MIGRATION_KEY, '1');
    localStorage.setItem(PIN_KEY, JSON.stringify(['ncm-decryptor']));
    const { useNavigation } = await freshStore();
    expect(useNavigation.getState().pinnedModules).toEqual(['ncm-decryptor']);

    useNavigation.getState().togglePin('ncm-decryptor');
    expect(useNavigation.getState().pinnedModules).toEqual([]);
    expect(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')).toEqual([]);
  });

  it('togglePin adds an unpinned module and persists it', async () => {
    const { useNavigation } = await freshStore();
    useNavigation.getState().togglePin('qr-tools');
    expect(useNavigation.getState().isPinned('qr-tools')).toBe(true);
    expect(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')).toContain('qr-tools');
  });
});