import type { PortType } from './types';

// src/modules/workflows/portCompatibility.ts
// Port type compatibility table — drives `isValidConnection` on the React Flow
// canvas so users can't wire incompatible ports (e.g. a video output into a
// PDF input).
//
// Rules:
//   1. Exact type match → always allowed (image → image, pdf → pdf).
//   2. Narrow → wide widening conversions are allowed (image → file, image →
//      images[] when collected via a multiple input).
//   3. Collection ports accept the scalar element (image → images[]).
//   4. Everything else is rejected.
//
// Mirrors Rete.js Socket assignability but expressed as a static table so the
// check stays O(1) and trivially auditable.

/** Source type → set of sink types it can be connected to. */
const ASSIGNABLE: Record<PortType, ReadonlySet<PortType>> = {
  // Scalars → same + wider + own collection
  image: new Set<PortType>(['image', 'file', 'images[]', 'files[]']),
  pdf: new Set<PortType>(['pdf', 'file', 'pdfs[]', 'files[]']),
  gif: new Set<PortType>(['gif', 'file', 'images[]', 'files[]']),
  video: new Set<PortType>(['video', 'file', 'files[]']),
  audio: new Set<PortType>(['audio', 'file', 'files[]']),
  subtitle: new Set<PortType>(['subtitle', 'file', 'files[]']),
  // `file` is the widest scalar: a generic file source may feed any typed
  // single-file input (the user is responsible for picking the right file).
  file: new Set<PortType>([
    'file',
    'files[]',
    'image',
    'images[]',
    'pdf',
    'pdfs[]',
    'gif',
    'video',
    'audio',
    'subtitle',
  ]),
  string: new Set<PortType>(['string']),
  number: new Set<PortType>(['number']),

  // Collections only accept their own element type or self (no downcasting —
  // a `files[]` cannot feed a single `image` because we don't know which
  // element is the right one).
  'images[]': new Set<PortType>(['images[]', 'files[]']),
  'pdfs[]': new Set<PortType>(['pdfs[]', 'files[]']),
  'files[]': new Set<PortType>(['files[]']),
};

/** Returns true iff a value of `source` can be fed into a `target` port. */
export const isAssignable = (source: PortType, target: PortType): boolean => {
  if (source === target) return true;
  return ASSIGNABLE[source]?.has(target) ?? false;
};

/** Human-readable type label for tooltips / badges. */
export const PORT_LABEL: Record<PortType, string> = {
  image: '图片',
  'images[]': '图片[]',
  pdf: 'PDF',
  'pdfs[]': 'PDF[]',
  gif: 'GIF',
  video: '视频',
  audio: '音频',
  subtitle: '字幕',
  file: '文件',
  'files[]': '文件[]',
  string: '文本',
  number: '数字',
};

/** Color per port type — used for Handle background and edge stroke. */
export const PORT_COLOR: Record<PortType, string> = {
  image: '#10b981',
  'images[]': '#34d399',
  pdf: '#3b82f6',
  'pdfs[]': '#60a5fa',
  gif: '#f59e0b',
  video: '#f43f5e',
  audio: '#8b5cf6',
  subtitle: '#eab308',
  file: '#64748b',
  'files[]': '#94a3b8',
  string: '#06b6d4',
  number: '#ec4899',
};
