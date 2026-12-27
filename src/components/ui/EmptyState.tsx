import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { FilePlus2, type LucideIcon } from 'lucide-react';

// src/components/ui/EmptyState.tsx
// Polished empty-state placeholder: large translucent icon + title +
// description + optional action. Framer-motion entrance: icon scales 0.8 → 1
// with a spring, and the text staggers in afterwards. This is the
// Task 5.2 evolution of modules/_shared/EmptyState — same default copy so
// existing callers keep working, with richer motion.

export interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  /** Optional call-to-action rendered below the description. */
  action?: ReactNode;
}

const SPRING = { type: 'spring' as const, stiffness: 320, damping: 18 };
const EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

const EmptyState = ({
  title = '拖入文件以开始',
  description = '支持批量操作 — 把文件拖到这里，或点击上方按钮选择。',
  icon: Icon = FilePlus2,
  action,
}: EmptyStateProps) => {
  return (
    <motion.div
      className="flex flex-col items-center justify-center gap-4 py-10 text-center"
      initial="hidden"
      animate="visible"
      variants={{
        hidden: { opacity: 1 },
        visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
      }}
    >
      <motion.div
        className="flex h-16 w-16 items-center justify-center rounded-full"
        style={{ backgroundColor: 'var(--color-accent-soft)' }}
        variants={{
          hidden: { opacity: 0, scale: 0.8 },
          visible: { opacity: 1, scale: 1, transition: SPRING },
        }}
        animate={{ y: [0, -4, 0] }}
        transition={{
          y: {
            duration: 2.4,
            ease: 'easeInOut',
            repeat: Infinity,
            repeatType: 'mirror',
          },
        }}
      >
        <Icon size={28} color="var(--color-accent)" />
      </motion.div>

      <motion.div
        variants={{
          hidden: { opacity: 0, y: 6 },
          visible: { opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE } },
        }}
        className="flex flex-col items-center gap-1"
      >
        <p
          className="text-[14px] font-semibold"
          style={{ color: 'var(--color-text)' }}
        >
          {title}
        </p>
        <p
          className="max-w-[320px] text-[12px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {description}
        </p>
      </motion.div>

      {action && (
        <motion.div
          variants={{
            hidden: { opacity: 0, y: 6 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE } },
          }}
        >
          {action}
        </motion.div>
      )}
    </motion.div>
  );
};

export default EmptyState;
