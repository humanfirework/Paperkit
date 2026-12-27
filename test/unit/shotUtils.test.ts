import { describe, expect, it } from 'vitest';
import {
  clampRect,
  isUsableSelection,
  normalizeRect,
} from '../../src/modules/screenshot/shotUtils';

// src/test — screenshot selection geometry.

describe('shotUtils', () => {
  it('normalises a rect drawn in any direction', () => {
    expect(normalizeRect(10, 20, 4, 8)).toEqual({ x: 4, y: 8, w: 6, h: 12 });
    expect(normalizeRect(4, 8, 10, 20)).toEqual({ x: 4, y: 8, w: 6, h: 12 });
  });

  it('clamps a rect into the image bounds', () => {
    expect(clampRect({ x: -5, y: -2, w: 20, h: 30 }, 10, 15)).toEqual({
      x: 0,
      y: 0,
      w: 10,
      h: 15,
    });
  });

  it('rejects accidental tiny selections', () => {
    expect(isUsableSelection({ x: 0, y: 0, w: 7, h: 20 })).toBe(false);
    expect(isUsableSelection({ x: 0, y: 0, w: 8, h: 8 })).toBe(true);
  });
});
