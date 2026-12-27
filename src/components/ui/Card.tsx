import type { ReactNode } from 'react';
import { motion, type Variants } from 'framer-motion';

// src/components/ui/Card.tsx
// Reusable surface card. Uses design tokens for radius / surface / border.
// When `hoverable` is set, the shadow strengthens on hover. Optional
// stagger entrance via the built-in variants (set initial="hidden"
// animate="visible" on a parent that has staggerChildren).

export interface CardProps {
  children: ReactNode;
  /** Enable hover shadow lift. */
  hoverable?: boolean;
  /** Use the stagger entrance variants (parent must stagger). */
  stagger?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}

const EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

const STAGGER_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: EASE },
  },
};

const Card = ({
  children,
  hoverable = false,
  stagger = false,
  className = '',
  style,
  onClick,
}: CardProps) => {
  return (
    <motion.div
      onClick={onClick}
      variants={stagger ? STAGGER_VARIANTS : undefined}
      whileHover={
        hoverable
          ? { boxShadow: 'var(--shadow-md)' }
          : undefined
      }
      transition={{ duration: 0.18, ease: EASE }}
      className={`rounded-[var(--radius-lg)] border ${className}`}
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
        boxShadow: hoverable ? 'var(--shadow-sm)' : undefined,
        ...(onClick ? { cursor: 'pointer' } : {}),
        ...style,
      }}
    >
      {children}
    </motion.div>
  );
};

export default Card;
