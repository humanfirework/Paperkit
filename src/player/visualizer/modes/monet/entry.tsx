// src/player/visualizer/modes/monet/entry.tsx
// Registry entry for the Monet visualizer (impressionist color blocks). Auto-
// discovered by registry.tsx via `import.meta.glob('./modes/*/entry.tsx')`.

import { defineVisualizer } from '../../definition';
import { MonetVisualizer } from './MonetVisualizer';

export default defineVisualizer({
  id: 'monet',
  labelKey: 'player.visualizerMonet',
  component: MonetVisualizer,
});
