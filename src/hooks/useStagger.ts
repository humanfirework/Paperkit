import type { Variants } from 'framer-motion';
import { spring } from '../lib/motion';

// src/hooks/useStagger.ts
// Returns framer-motion variants for a parent container that staggers its
// children's entrance. Spread the parent variants onto a motion.div and the
// child variants onto each motion.* child — the parent's staggerChildren
// drives the cascade. Item entrance uses the shared spring preset
// (stiffness 300 / damping 26) so the whole app shares one motion feel.

export interface UseStaggerOptions {
  /** Delay between each child animating in. */
  stagger?: number;
  /** Delay before the first child starts. */
  delayChildren?: number;
}

export interface UseStaggerResult {
  /** Parent container variants — set on the wrapping motion.div. */
  container: Variants;
  /** Child item variants — set on each motion.* child. */
  item: Variants;
}

export const useStagger = (
  options: UseStaggerOptions = {},
): UseStaggerResult => {
  const { stagger = 0.025, delayChildren = 0 } = options;

  const container: Variants = {
    hidden: { opacity: 1 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: stagger,
        delayChildren,
      },
    },
  };

  const item: Variants = {
    hidden: { opacity: 0, y: 8 },
    visible: {
      opacity: 1,
      y: 0,
      transition: spring,
    },
  };

  return { container, item };
};

export default useStagger;
