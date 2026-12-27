// src/player/visualizer/modes/fume/entry.tsx
// Registry entry for the Fume visualizer (shader smoke background). Auto-
// discovered by registry.tsx via `import.meta.glob('./modes/*/entry.tsx')`.

import { defineVisualizer } from '../../definition';
import { FumeVisualizer } from './FumeVisualizer';

export default defineVisualizer({
  id: 'fume',
  labelKey: 'player.visualizerFume',
  component: FumeVisualizer,
});
