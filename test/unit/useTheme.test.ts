import { describe, it, expect, beforeEach } from 'vitest';
import { useTheme, initTheme, type ThemeMode } from '../../src/theme/useTheme';

// test/unit/useTheme.test.ts
// Zustand store tests for theme mode + accent. The store uses `persist`
// (localStorage key "mediaforge-theme"), so each test resets storage to get a
// deterministic starting state.

const resetStore = () => {
  // Wipe persisted state, then reset the live store to defaults.
  localStorage.removeItem('mediaforge-theme');
  useTheme.setState({ mode: 'dark', accent: '#6366f1' });
  // Re-apply so <html> dataset stays in sync.
  initTheme();
};

describe('useTheme', () => {
  beforeEach(() => {
    resetStore();
  });

  it('initialises with mode="dark" (the built-in default)', () => {
    expect(useTheme.getState().mode).toBe('dark' as ThemeMode);
  });

  it('toggleMode flips light <-> dark', () => {
    expect(useTheme.getState().mode).toBe('dark');
    useTheme.getState().toggleMode();
    expect(useTheme.getState().mode).toBe('light');
    useTheme.getState().toggleMode();
    expect(useTheme.getState().mode).toBe('dark');
  });

  it('setAccent updates the accent color', () => {
    expect(useTheme.getState().accent).toBe('#6366f1');
    useTheme.getState().setAccent('#ff0000');
    expect(useTheme.getState().accent).toBe('#ff0000');
  });

  it('setMode("dark") writes data-theme="dark" onto <html>', () => {
    useTheme.getState().setMode('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    useTheme.getState().setMode('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('setMode also reflects the accent onto the --color-accent CSS var', () => {
    useTheme.getState().setAccent('#00ff00');
    useTheme.getState().setMode('dark');
    const cssVar = document.documentElement.style.getPropertyValue('--color-accent');
    expect(cssVar).toBe('#00ff00');
  });

  it('persists mode + accent to localStorage', () => {
    useTheme.getState().setMode('light');
    useTheme.getState().setAccent('#123456');
    const raw = localStorage.getItem('mediaforge-theme');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { state: { mode: string; accent: string } };
    expect(parsed.state.mode).toBe('light');
    expect(parsed.state.accent).toBe('#123456');
  });
});
