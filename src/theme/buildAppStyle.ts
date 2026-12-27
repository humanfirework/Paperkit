import type { CSSProperties } from 'react';
import type { ThemeMode } from './useTheme';

// src/theme/buildAppStyle.ts
// Aggregates CSS variables into a React CSSProperties object for the top-level
// app shell, mirroring folia's buildAppStyle pattern but driven by our tokens.

export interface AppStyleInput {
  mode: ThemeMode;
  accent?: string;
}

export interface AppStyle extends CSSProperties {
  '--color-bg'?: string;
  '--color-surface'?: string;
  '--color-accent'?: string;
  backgroundColor: string;
  color: string;
  fontFamily: string;
}

export const buildAppStyle = ({ mode, accent }: AppStyleInput): AppStyle => {
  const style: AppStyle = {
    backgroundColor: 'var(--color-bg)',
    color: 'var(--color-text)',
    fontFamily: 'var(--font-sans)',
  };
  // Surface + accent are exposed as inline CSS vars so children can resolve
  // them even when the surrounding context overrides them.
  style['--color-surface'] = mode === 'dark' ? '#1a1d23' : '#ffffff';
  if (accent) {
    style['--color-accent'] = accent;
  }
  return style;
};
