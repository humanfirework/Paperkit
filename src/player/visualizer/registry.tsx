// src/player/visualizer/registry.tsx
// Auto-discovers visualizer modes via import.meta.glob. Each mode ships an
// `entry.tsx` that calls `defineVisualizer({...})` — this file eagerly imports
// all of them and indexes by id. Mirrors Folia's visualizer registry pattern.

import type { VisualizerMode, VisualizerRegistryEntry } from '../types';
import { defineVisualizer } from './definition';

// Eagerly import every mode's entry.tsx. The glob key is the relative path
// (e.g. './modes/classic/entry.tsx'); the value is whatever the module's
// default export resolves to — which our entry files set to the
// VisualizerRegistryEntry returned by defineVisualizer.
const modules = import.meta.glob<{ default: VisualizerRegistryEntry }>(
  './modes/*/entry.tsx',
  { eager: true },
);

const entries: VisualizerRegistryEntry[] = Object.values(modules).map(
  (m) => m.default,
);

const byId = new Map<VisualizerMode, VisualizerRegistryEntry>(
  entries.map((e) => [e.id, e]),
);

/** All registered modes (order = discovery order = stable across reloads). */
export const visualizers: VisualizerRegistryEntry[] = entries;

/** Look up a mode by id. Returns the first registered mode as a fallback. */
export const getVisualizer = (
  id: VisualizerMode,
): VisualizerRegistryEntry | null => byId.get(id) ?? entries[0] ?? null;

/** Convenience: list of {id, labelKey} for UI selectors. */
export const visualizerOptions = entries.map((e) => ({
  id: e.id,
  labelKey: e.labelKey,
}));

// Re-export the defineVisualizer helper so entry files can import from a
// single canonical path if they prefer (most use `../definition` directly).
export { defineVisualizer };
