import { useReducedMotion as useFramerReducedMotion } from 'framer-motion';
import { Transition } from 'framer-motion';

/**
 * Hook to detect prefers-reduced-motion.
 * When true, components should:
 * - Disable all transform/scale animations (set duration to 0)
 * - Keep opacity transitions (for visibility)
 * - Disable parallax, magnetic buttons, drag-to-close
 */
export function useReducedMotion(): boolean {
  return useFramerReducedMotion() ?? false;
}

/**
 * Returns a transition that respects reduced motion.
 * If reduced motion is on, returns a fast opacity-only transition.
 */
export function useMotionTransition(transition: Transition): Transition {
  const reduced = useReducedMotion();
  if (reduced) {
    return { duration: 0.01 };
  }
  return transition;
}
