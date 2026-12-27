// src/modules/screenshot/shotUtils.ts
// Pure geometry helpers for the screenshot tool — kept separate so the
// selection maths can be unit-tested without a canvas.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Build a positive rect from two points. */
export const normalizeRect = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Rect => ({
  x: Math.min(x1, x2),
  y: Math.min(y1, y2),
  w: Math.abs(x2 - x1),
  h: Math.abs(y2 - y1),
});

/** Clamp a rect to the given bounds (0,0,bw,bh). */
export const clampRect = (rect: Rect, bw: number, bh: number): Rect => {
  const x = Math.max(0, Math.min(rect.x, bw));
  const y = Math.max(0, Math.min(rect.y, bh));
  const w = Math.max(0, Math.min(rect.w, bw - x));
  const h = Math.max(0, Math.min(rect.h, bh - y));
  return { x, y, w, h };
};

/** True when the rect is large enough to be a deliberate selection. */
export const isUsableSelection = (rect: Rect): boolean =>
  rect.w >= 8 && rect.h >= 8;
