// src/player/visualizer/definition.ts
// Visualizer registry contract — borrowed from Folia's defineVisualizer but
// trimmed to our props. Each mode lives in its own folder under
// `visualizer/modes/<mode>/entry.tsx` and is auto-discovered via
// import.meta.glob (see registry.tsx).

import type { VisualizerRegistryEntry, VisualizerSharedProps } from '../types';

/** Builder for a visualizer registry entry. Modes call this in their
 *  `entry.tsx` and the registry collects them via import.meta.glob. */
export const defineVisualizer = (
  entry: VisualizerRegistryEntry,
): VisualizerRegistryEntry => entry;

/** The shared props shape re-exported for convenience — modes import from
 *  here so they don't need to know about the types.ts path. */
export type { VisualizerSharedProps };
