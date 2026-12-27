import { describe, it, expect, beforeEach } from 'vitest';
import { useCommandPalette } from '../../src/command-palette/useCommandPalette';

// test/unit/useCommandPalette.test.ts
// Zustand store tests for the command palette overlay. The store computes
// matches from the live REGISTRY via getAllCommands(), so importing it pulls
// in every module entry — the Tauri mocks in test/setup.ts keep that graph
// quiet.

const resetPalette = () => {
  useCommandPalette.setState({
    isOpen: false,
    query: '',
    activeIndex: 0,
    actionPanel: null,
    matches: useCommandPalette.getState().matches,
  });
};

describe('useCommandPalette', () => {
  beforeEach(() => {
    resetPalette();
  });

  it('starts closed', () => {
    expect(useCommandPalette.getState().isOpen).toBe(false);
  });

  it('open() sets isOpen=true and resets the query', () => {
    useCommandPalette.getState().open();
    const s = useCommandPalette.getState();
    expect(s.isOpen).toBe(true);
    expect(s.query).toBe('');
    expect(s.activeIndex).toBe(0);
  });

  it('close() sets isOpen=false', () => {
    useCommandPalette.getState().open();
    expect(useCommandPalette.getState().isOpen).toBe(true);
    useCommandPalette.getState().close();
    expect(useCommandPalette.getState().isOpen).toBe(false);
  });

  it('toggle() flips the open state', () => {
    expect(useCommandPalette.getState().isOpen).toBe(false);
    useCommandPalette.getState().toggle();
    expect(useCommandPalette.getState().isOpen).toBe(true);
    useCommandPalette.getState().toggle();
    expect(useCommandPalette.getState().isOpen).toBe(false);
  });

  it('setQuery("mp3") yields non-empty matches including audio-related commands', () => {
    useCommandPalette.getState().setQuery('mp3');
    const { matches, query } = useCommandPalette.getState();
    expect(query).toBe('mp3');
    expect(matches.length).toBeGreaterThan(0);
    // ncm-decryptor + video-to-audio both have "MP3" in their description,
    // so the fuzzy matcher should surface them.
    const ids = matches.map((m) => m.id);
    expect(
      ids.includes('module:ncm-decryptor') ||
        ids.includes('module:video-to-audio'),
    ).toBe(true);
  });

  it('empty query returns the full (capped) match list', () => {
    useCommandPalette.getState().setQuery('');
    const { matches } = useCommandPalette.getState();
    expect(matches.length).toBeGreaterThan(0);
    // Module commands should be present in the empty-query baseline.
    expect(matches.some((m) => m.group === 'module')).toBe(true);
  });

  it('matches module tag keywords (e.g. "qrcode" → 二维码工具)', () => {
    useCommandPalette.getState().setQuery('qrcode');
    const ids = useCommandPalette.getState().matches.map((m) => m.id);
    expect(ids.includes('module:qr-tools')).toBe(true);
  });

  it('matches format keywords (e.g. "sprite" → 视频缩略图)', () => {
    useCommandPalette.getState().setQuery('sprite');
    const ids = useCommandPalette.getState().matches.map((m) => m.id);
    expect(ids.includes('module:video-thumbnailer')).toBe(true);
  });

  it('setActiveIndex moves the highlighted row', () => {
    useCommandPalette.getState().open();
    useCommandPalette.getState().setActiveIndex(2);
    expect(useCommandPalette.getState().activeIndex).toBe(2);
  });

  it('moveActive wraps around the match list bounds', () => {
    useCommandPalette.getState().open();
    const len = useCommandPalette.getState().matches.length;
    expect(len).toBeGreaterThan(0);
    useCommandPalette.getState().setActiveIndex(0);
    useCommandPalette.getState().moveActive(-1);
    // -1 from 0 should wrap to the last index.
    expect(useCommandPalette.getState().activeIndex).toBe(len - 1);
    useCommandPalette.getState().moveActive(1);
    // +1 from last should wrap back to 0.
    expect(useCommandPalette.getState().activeIndex).toBe(0);
  });
});
