import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RollingNumber, Spinner } from '../../components/ui';
import type { ConversionStatus } from './types';

// src/modules/_shared/ProgressBar.tsx
// Conversion progress bar with:
//   • rolling percentage number (RollingNumber → useMotionValue + animate)
//   • circular progress ring (SVG stroke-dashoffset)
//   • bar width animation
//   • spring celebration + green check on `done`
//   • red tint + shake animation on `error`
//   • spinning Spinner + current filename while `running`

export interface ProgressBarProps {
  current: number;
  total: number;
  fileName?: string;
  status: ConversionStatus;
  message?: string;
}

const EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

// Ring geometry (24px diameter).
const RING_SIZE = 24;
const RING_STROKE = 2.5;
const RING_R = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_R;

const ProgressRing = ({ percent }: { percent: number }) => (
  <svg
    width={RING_SIZE}
    height={RING_SIZE}
    viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
    className="shrink-0 -rotate-90"
    aria-hidden
  >
    <circle
      cx={RING_SIZE / 2}
      cy={RING_SIZE / 2}
      r={RING_R}
      fill="none"
      stroke="var(--color-surface-2)"
      strokeWidth={RING_STROKE}
    />
    <motion.circle
      cx={RING_SIZE / 2}
      cy={RING_SIZE / 2}
      r={RING_R}
      fill="none"
      stroke="var(--color-accent)"
      strokeWidth={RING_STROKE}
      strokeLinecap="round"
      strokeDasharray={RING_CIRC}
      initial={{ strokeDashoffset: RING_CIRC }}
      animate={{
        strokeDashoffset: RING_CIRC - (RING_CIRC * percent) / 100,
      }}
      transition={{ duration: 0.4, ease: EASE }}
    />
  </svg>
);

export default function ProgressBar({
  current,
  total,
  fileName,
  status,
  message,
}: ProgressBarProps) {
  const { t } = useTranslation();
  const percent =
    total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
  const visible = status !== 'idle';

  const isError = status === 'error';
  const isDone = status === 'done';
  const isRunning = status === 'running';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
          className="overflow-hidden"
        >
          <motion.div
            className="flex items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2"
            animate={
              isError
                ? { x: [0, -4, 4, -3, 3, 0] }
                : { x: 0 }
            }
            transition={
              isError
                ? { duration: 0.4, ease: EASE }
                : { duration: 0.18, ease: EASE }
            }
            style={{
              borderColor: isError
                ? 'var(--color-error)'
                : isDone
                  ? 'var(--color-success)'
                  : 'var(--color-border)',
              backgroundColor: isError
                ? 'rgba(220, 38, 38, 0.06)'
                : 'var(--color-surface)',
            }}
          >
            {/* Left indicator: ring while running, check on done, alert on error */}
            <div className="flex shrink-0 items-center justify-center" style={{ width: 24, height: 24 }}>
              {isRunning && <ProgressRing percent={percent} />}
              {isDone && (
                <motion.span
                  initial={{ scale: 0, rotate: -30 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{
                    type: 'spring',
                    stiffness: 320,
                    damping: 14,
                  }}
                >
                  <CheckCircle2 size={22} color="var(--color-success)" />
                </motion.span>
              )}
              {isError && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{
                    type: 'spring',
                    stiffness: 320,
                    damping: 14,
                  }}
                >
                  <AlertCircle size={22} color="var(--color-error)" />
                </motion.span>
              )}
            </div>

            <div className="flex flex-1 flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px]">
                <span
                  className="flex min-w-0 items-center gap-1.5 truncate font-medium"
                  style={{ color: 'var(--color-text)' }}
                >
                  {isRunning && (
                    <Spinner size={12} color="var(--color-accent)" />
                  )}
                  <span className="truncate">
                    {isError
                      ? (message ?? t('status.error'))
                      : isDone
                        ? (message ?? t('status.done'))
                        : (fileName ?? message ?? t('common.processing'))}
                  </span>
                </span>
                <span
                  className="ml-3 shrink-0 tabular-nums"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <RollingNumber value={current} className="tabular-nums" />/{total} · <RollingNumber value={percent} className="tabular-nums" />%
                </span>
              </div>

              <div
                className="relative h-1.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    backgroundColor: isError
                      ? 'var(--color-error)'
                      : isDone
                        ? 'var(--color-success)'
                        : 'var(--color-accent)',
                  }}
                  initial={{ width: 0 }}
                  animate={{ width: `${percent}%` }}
                  transition={{ duration: 0.25, ease: EASE }}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
