// src/player/visualizer/modes/classic/entry.tsx
// Registry entry for the Classic visualizer (lyric-scroll mode). Auto-
// discovered by registry.tsx via `import.meta.glob('./modes/*/entry.tsx')`.

import { defineVisualizer } from '../../definition';
import { ClassicVisualizer } from './ClassicVisualizer';

export default defineVisualizer({
  id: 'classic',
  labelKey: 'player.visualizerClassic',
  component: ClassicVisualizer,
});
