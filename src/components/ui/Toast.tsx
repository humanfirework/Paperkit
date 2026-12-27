import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { toastVariants } from '../../lib/motion';

// src/components/ui/Toast.tsx
// Toast notification system. A Zustand store (useToast) holds the active
// stack; the <Toast /> container renders them in the top-right corner with a
// spring entrance and auto-dismiss after 3s. Three severities map to the
// success / error / accent status colours.

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  /** Override the default 3s auto-dismiss (ms). 0 = sticky. */
  duration?: number;
}

export interface ToastStore {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'>) => string;
  remove: (id: string) => void;
}

let counter = 0;
const nextId = () => `toast-${Date.now()}-${counter++}`;

export const useToast = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId();
    const item: ToastItem = { id, duration: 3000, ...toast };
    set({ toasts: [...get().toasts, item] });
    if (item.duration && item.duration > 0) {
      window.setTimeout(() => {
        get().remove(id);
      }, item.duration);
    }
    return id;
  },
  remove: (id) => {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

/** Convenience helpers for the three severities. */
export const toast = {
  success: (message: string, duration?: number) =>
    useToast.getState().push({ type: 'success', message, duration }),
  error: (message: string, duration?: number) =>
    useToast.getState().push({ type: 'error', message, duration }),
  info: (message: string, duration?: number) =>
    useToast.getState().push({ type: 'info', message, duration }),
};

const TYPE_ICON: Record<ToastType, typeof Info> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

const TYPE_COLOR: Record<ToastType, string> = {
  success: 'var(--color-success)',
  error: 'var(--color-error)',
  info: 'var(--color-accent)',
};

const ToastRow = ({ item }: { item: ToastItem }) => {
  const remove = useToast((s) => s.remove);
  const Icon = TYPE_ICON[item.type];
  const color = TYPE_COLOR[item.type];

  return (
    <motion.div
      layout
      variants={toastVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDragEnd={(_, info) => {
        if (info.offset.x > 80) remove(item.id);
      }}
      className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border px-3.5 py-2.5 shadow-[var(--shadow-md)]"
      style={{
        backgroundColor: 'var(--color-surface-raised)',
        borderColor: 'var(--color-border)',
        minWidth: 240,
        maxWidth: 360,
        cursor: 'grab',
      }}
    >
      <Icon size={16} color={color} className="mt-0.5 shrink-0" />
      <span
        className="flex-1 text-[13px] leading-snug"
        style={{ color: 'var(--color-text)' }}
      >
        {item.message}
      </span>
      <button
        type="button"
        onClick={() => remove(item.id)}
        aria-label="close"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-2)]"
        style={{ color: 'var(--color-text-subtle)' }}
      >
        <X size={12} />
      </button>
    </motion.div>
  );
};

/** Container — mount once at the app root (top-right corner). */
const Toast = () => {
  const toasts = useToast((s) => s.toasts);

  // Stable empty array reference to avoid re-renders when list is empty.
  const items = useMemo(() => toasts, [toasts]);

  // Clean up sticky toasts on unmount (defensive — container stays mounted).
  useEffect(() => {
    return () => useToast.setState({ toasts: [] });
  }, []);

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[9800] flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <div key={item.id} className="pointer-events-auto">
            <ToastRow item={item} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
};

export default Toast;
