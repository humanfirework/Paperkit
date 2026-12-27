import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

// src/components/ui/Tooltip.tsx
// Task 3.4 — Hover tooltip with a configurable show delay (default 500ms),
// spring entrance/exit, and a small arrow pointing at the trigger. Renders
// above/below/left/right of the children.

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
}

const ARROW_SIZE = 6;

export function Tooltip({
  content,
  children,
  side = 'top',
  delay = 500,
}: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setVisible(true), delay);
  };
  const hide = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setVisible(false);
  };

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const sideStyle: CSSProperties =
    side === 'top'
      ? { bottom: '100%', marginBottom: ARROW_SIZE + 2, left: '50%', transform: 'translateX(-50%)' }
      : side === 'bottom'
        ? { top: '100%', marginTop: ARROW_SIZE + 2, left: '50%', transform: 'translateX(-50%)' }
        : side === 'left'
          ? { right: '100%', marginRight: ARROW_SIZE + 2, top: '50%', transform: 'translateY(-50%)' }
          : { left: '100%', marginLeft: ARROW_SIZE + 2, top: '50%', transform: 'translateY(-50%)' };

  const arrowStyle: CSSProperties =
    side === 'top'
      ? { bottom: -ARROW_SIZE / 2, left: '50%', marginLeft: -ARROW_SIZE / 2 }
      : side === 'bottom'
        ? { top: -ARROW_SIZE / 2, left: '50%', marginLeft: -ARROW_SIZE / 2 }
        : side === 'left'
          ? { right: -ARROW_SIZE / 2, top: '50%', marginTop: -ARROW_SIZE / 2 }
          : { left: -ARROW_SIZE / 2, top: '50%', marginTop: -ARROW_SIZE / 2 };

  return (
    <div
      style={{ position: 'relative', display: 'inline-block' }}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      <AnimatePresence>
        {visible && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            style={{
              position: 'absolute',
              ...sideStyle,
              padding: '4px 8px',
              backgroundColor: 'var(--color-text)',
              color: 'var(--color-surface)',
              fontSize: 'var(--text-xs)',
              borderRadius: 'var(--radius-sm)',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              zIndex: 1000,
            }}
          >
            {content}
            <span
              style={{
                position: 'absolute',
                width: ARROW_SIZE,
                height: ARROW_SIZE,
                backgroundColor: 'var(--color-text)',
                transform:
                  side === 'top' || side === 'bottom' ? 'rotate(45deg)' : 'rotate(45deg)',
                ...arrowStyle,
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default Tooltip;
