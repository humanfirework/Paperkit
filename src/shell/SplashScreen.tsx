import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import BrandMark from './BrandMark';

// src/shell/SplashScreen.tsx
// Brief boot animation: the brand mark scales 0.82 → 1 + fades in over 400ms
// with a thin progress ring beneath, then notifies the parent so it can
// unmount. Kept deliberately quiet — no logo glow, no particles.

// 24px ring geometry.
const RING_SIZE = 24;
const RING_STROKE = 2.5;
const RING_R = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRC = 2 * Math.PI * RING_R;

export default function SplashScreen({
  onComplete,
}: {
  onComplete: () => void;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 400);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center"
      style={{ backgroundColor: 'var(--color-bg)' }}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
    >
      <motion.div
        className="flex flex-col items-center gap-3"
        initial={{ scale: 0.82, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <BrandMark size={48} />
        <h1
          className="font-display text-[24px]"
          style={{ color: 'var(--color-text)' }}
        >
          {t('app.name')}
        </h1>
        <p
          className="text-[12px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('app.tagline')}
        </p>
        {/* Boot progress ring — fills from 0 to 100% over 500ms. */}
        <svg
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          className="-rotate-90"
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
            animate={{ strokeDashoffset: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
      </motion.div>
    </motion.div>
  );
}
