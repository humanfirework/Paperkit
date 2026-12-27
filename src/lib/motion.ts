import { Transition, Variants } from 'framer-motion';

// === Spring presets (iOS standard feel) ===
// Reference: Apple HIG, stiffness 300 / damping 26 is the iOS default.
export const spring: Transition = {
  type: 'spring',
  stiffness: 300,
  damping: 26,
  mass: 1,
};

export const springSlow: Transition = {
  type: 'spring',
  stiffness: 200,
  damping: 28,
  mass: 1,
};

export const springFast: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 30,
  mass: 1,
};

// Easing curves (use only for color/opacity transitions, NOT for transforms)
export const easeOut: Transition = {
  duration: 0.2,
  ease: [0.16, 1, 0.3, 1], // expo out
};

export const easeInOut: Transition = {
  duration: 0.3,
  ease: [0.65, 0, 0.35, 1],
};

// === Common variant patterns ===

// Page transition: old page exits up + fade, new page enters from below + fade
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: spring },
  exit: { opacity: 0, y: -12, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] } },
};

// Stagger container: children animate in sequence
export const staggerContainer: Variants = {
  animate: {
    transition: {
      staggerChildren: 0.025, // 25ms
      delayChildren: 0.02,
    },
  },
};

// Stagger item (for use inside staggerContainer)
export const staggerItem: Variants = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: spring },
  exit: { opacity: 0, y: -4, transition: { duration: 0.1 } },
};

// Modal: backdrop blur 0→20px, content scale 0.96→1 + y 8→0
export const modalBackdropVariants: Variants = {
  initial: { opacity: 0, backdropFilter: 'blur(0px)' },
  animate: { opacity: 1, backdropFilter: 'blur(20px)', transition: { duration: 0.25 } },
  exit: { opacity: 0, backdropFilter: 'blur(0px)', transition: { duration: 0.2 } },
};

export const modalContentVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0, transition: spring },
  exit: { opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.15 } },
};

// Toast: slide in from right, slide out on drag
export const toastVariants: Variants = {
  initial: { opacity: 0, x: 40, scale: 0.9 },
  animate: { opacity: 1, x: 0, scale: 1, transition: spring },
  exit: { opacity: 0, x: 80, scale: 0.9, transition: { duration: 0.2 } },
};

// Drop zone: scale 1.02 + border pulse on drag enter
export const dropZoneVariants: Variants = {
  idle: { scale: 1, transition: spring },
  active: { scale: 1.02, transition: spring },
};

// === Reduced motion ===
// When prefers-reduced-motion: reduce, all motion becomes instant (0ms) except opacity.
export function withReducedMotion(transition: Transition): Transition {
  return transition; // The useReducedMotion hook handles this at the component level
}
