import { useEffect } from 'react';
import { motion, useMotionValue, animate, useTransform } from 'framer-motion';
import { useReducedMotion } from '../../lib/useReducedMotion';

interface RollingNumberProps {
  value: number;
  duration?: number;
  format?: (n: number) => string;
  className?: string;
}

export function RollingNumber({
  value,
  duration = 0.5,
  format = (n) => Math.round(n).toString(),
  className = '',
}: RollingNumberProps) {
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(value);
  const rounded = useTransform(motionValue, (latest) => format(latest));

  useEffect(() => {
    // When reduced motion is preferred, skip the rolling animation and
    // display the final value immediately.
    if (reduced) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
    });
    return controls.stop;
  }, [value, duration, motionValue, reduced]);

  return <motion.span className={className}>{rounded}</motion.span>;
}

export default RollingNumber;
