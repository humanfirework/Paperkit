import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { toastVariants } from '../../lib/motion';

// src/components/ui/Toast.tsx
// Toast notification system. A Zustand store (useToast) holds the active
// stack; the <Toast /> container renders them in the top-right corner with a
// spring entrance and auto-dismiss.
//
// Behaviour rules (kept deliberately predictable — earlier versions left
// errors on screen forever because `duration: undefined` overrode the
// default during object spread):
//   • Every toast auto-dismisses: success 3s, info 4s, error 6s.
//     Pass `duration: 0` explicitly to make one sticky.
//   • Pushing an identical (type, message) pair restarts the timer of the
//     existing toast instead of stacking duplicates (batch loops used to
//     flood the corner).
//   • At most MAX_TOASTS are visible; the oldest is dropped first.
//   • Hovering a toast pauses its timer; leaving resumes the remainder.

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  /** Resolved auto-dismiss delay in ms. 0 = sticky. */
  duration: number;
}

export interface ToastStore {
  toasts: ToastItem[];
  push: (toast: { type: ToastType; message: string; duration?: number }) => string;
  remove: (id: string) => void;
  /** Pause the auto-dismiss timer (used while hovering a toast). */
  pause: (id: string) => void;
  /** Resume a paused timer with the remaining time. */
  resume: (id: string) => void;
}

export const TOAST_DEFAULT_DURATION: Record<ToastType, number> = {
  success: 3000,
  info: 4000,
  error: 6000,
};

export const TOAST_MAX_VISIBLE = 4;

interface TimerEntry {
  handle: number;
  remaining: number;
  startedAt: number;
}

const timers = new Map<string, TimerEntry>();
let counter = 0;
const nextId = () => `toast-${Date.now()}-${counter++}`;

const clearTimer = (id: string) => {
  const entry = timers.get(id);
  if (!entry) return;
  if (entry.handle) window.clearTimeout(entry.handle);
  timers.delete(id);
};

const armTimer = (id: string, ms: number) => {
  const handle = window.setTimeout(() => {
    timers.delete(id);
    useToast.getState().remove(id);
  }, ms);
  timers.set(id, { handle, remaining: ms, startedAt: Date.now() });
};

const clearAllTimers = () => {
  for (const entry of timers.values()) {
    if (entry.handle) window.clearTimeout(entry.handle);
  }
  timers.clear();
};

export const useToast = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId();
    const type: ToastType = toast.type ?? 'info';
    const duration =
      typeof toast.duration === 'number' && toast.duration >= 0
        ? toast.duration
        : TOAST_DEFAULT_DURATION[type];
    const item: ToastItem = { id, type, message: toast.message, duration };

    // De-dupe: an identical toast that is still on screen is replaced (its
    // timer restarts) instead of stacking another copy.
    const existing = get().toasts.find(
      (t) => t.type === item.type && t.message === item.message,
    );
    if (existing) clearTimer(existing.id);

    let next = existing
      ? get().toasts.filter((t) => t.id !== existing.id)
      : [...get().toasts];
    next.push(item);
    // Cap the stack: drop oldest entries (and their timers) beyond the limit.
    while (next.length > TOAST_MAX_VISIBLE) {
      const dropped = next.shift();
      if (dropped) clearTimer(dropped.id);
    }
    set({ toasts: next });

    if (item.duration > 0) armTimer(id, item.duration);
    return id;
  },
  remove: (id) => {
    clearTimer(id);
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  pause: (id) => {
    const entry = timers.get(id);
    if (!entry || !entry.handle) return;
    window.clearTimeout(entry.handle);
    entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt));
    entry.handle = 0;
  },
  resume: (id) => {
    const entry = timers.get(id);
    if (!entry || entry.handle) return;
    if (entry.remaining <= 0) {
      timers.delete(id);
      useToast.getState().remove(id);
      return;
    }
    entry.startedAt = Date.now();
    entry.handle = window.setTimeout(() => {
      timers.delete(id);
      useToast.getState().remove(id);
    }, entry.remaining);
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
  const pause = useToast((s) => s.pause);
  const resume = useToast((s) => s.resume);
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
      onMouseEnter={() => pause(item.id)}
      onMouseLeave={() => resume(item.id)}
      role={item.type === 'error' ? 'alert' : 'status'}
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
        className="flex-1 break-words text-[13px] leading-snug"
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

  // Clean up timers on unmount (defensive — container stays mounted).
  useEffect(() => {
    return () => {
      clearAllTimers();
      useToast.setState({ toasts: [] });
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed right-4 top-4 z-[9800] flex flex-col gap-2"
      aria-live="polite"
    >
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