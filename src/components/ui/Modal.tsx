import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { modalBackdropVariants, modalContentVariants } from '../../lib/motion';
import { useReducedMotion } from '../../lib/useReducedMotion';

// src/components/ui/Modal.tsx
// Generic modal overlay: backdrop blur 0→20px + centered card that scales
// 0.96→1 + y 8→0 with a spring. Mirrors the animation pattern used by
// SettingsModal so both feel native. Escape closes; clicking the backdrop
// closes (both gated by `onClose`). The card can be dragged down (≥100px)
// to dismiss, iOS-sheet style.

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Max width in px (default 480). */
  maxWidth?: number;
  /** Disable backdrop-click close (e.g. for required dialogs). */
  disableBackdropClose?: boolean;
}

const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  maxWidth = 480,
  disableBackdropClose = false,
}: ModalProps) => {
  // Escape closes.
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  const reduced = useReducedMotion();
  // When reduced motion is preferred, drop transform animations and snap
  // opacity instantly (duration: 0). Drag-to-dismiss is also disabled.
  const backdropVariants = reduced
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0 } },
        exit: { opacity: 0, transition: { duration: 0 } },
      }
    : modalBackdropVariants;
  const contentVariants = reduced
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0 } },
        exit: { opacity: 0, transition: { duration: 0 } },
      }
    : modalContentVariants;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[9100] flex items-center justify-center px-4"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.32)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
          variants={backdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          onClick={() => {
            if (!disableBackdropClose) onClose();
          }}
        >
          <motion.div
            className="flex max-h-[80vh] flex-col overflow-hidden rounded-[var(--radius-xl)] border shadow-[var(--shadow-xl)]"
            style={{
              maxWidth,
              width: '100%',
              borderColor: 'var(--color-border-strong)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
              cursor: 'grab',
            }}
            variants={contentVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            drag={reduced ? false : 'y'}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.4}
            onDragEnd={(_, info) => {
              if (info.offset.y > 100) onClose();
            }}
          >
            {title && (
              <header
                className="flex h-[52px] shrink-0 items-center justify-between border-b px-4"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <span
                  className="text-[14px] font-semibold"
                  style={{ color: 'var(--color-text)' }}
                >
                  {title}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="close"
                  className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-surface-2)]"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X size={16} />
                </button>
              </header>
            )}

            {children && (
              <div
                className="flex-1 overflow-y-auto p-6"
                style={{ backgroundColor: 'var(--color-bg)' }}
              >
                {children}
              </div>
            )}

            {footer && (
              <footer
                className="flex shrink-0 items-center justify-end gap-2 border-t px-4 py-3"
                style={{ borderColor: 'var(--color-border)' }}
              >
                {footer}
              </footer>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default Modal;
