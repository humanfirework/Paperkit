// src/player/visualizer/modes/cadenza/entry.tsx
// Registry entry for the Cadenza visualizer (3D floating cover). Auto-
// discovered by registry.tsx via `import.meta.glob('./modes/*/entry.tsx')`.

import { defineVisualizer } from '../../definition';
import { CadenzaVisualizer } from './CadenzaVisualizer';

export default defineVisualizer({
  id: 'cadenza',
  labelKey: 'player.visualizerCadenza',
  component: CadenzaVisualizer,
});
