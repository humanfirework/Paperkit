import { motion } from 'framer-motion';
import { useState } from 'react';

// src/components/ui/Slider.tsx
// Task 3.4 — Custom range slider. The native <input type="range"> is
// invisible on top (handles keyboard + pointer interaction) while a styled
// track + accent fill + animated thumb render below. The thumb scales up on
// hover. An optional label row shows the formatted value.

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label?: string;
  /** Format the numeric value for the label row (e.g. `v => `${v}%``). */
  format?: (v: number) => string;
  disabled?: boolean;
  className?: string;
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  format,
  disabled = false,
  className = '',
}: SliderProps) {
  const [hovered, setHovered] = useState(false);
  const range = max - min;
  const percent = range > 0 ? ((value - min) / range) * 100 : 0;

  return (
    <div className={className} style={{ width: '100%', opacity: disabled ? 0.5 : 1 }}>
      {label && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 6,
          }}
        >
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-muted)',
            }}
          >
            {label}
          </span>
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {format ? format(value) : value}
          </span>
        </div>
      )}
      <div
        style={{
          position: 'relative',
          height: 24,
          display: 'flex',
          alignItems: 'center',
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div
          style={{
            width: '100%',
            height: 4,
            backgroundColor: 'var(--color-surface-2)',
            borderRadius: 'var(--radius-full)',
          }}
        >
          <div
            style={{
              width: `${percent}%`,
              height: '100%',
              backgroundColor: 'var(--color-accent)',
              borderRadius: 'var(--radius-full)',
            }}
          />
        </div>
        <motion.div
          animate={{ scale: hovered ? 1.5 : 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          style={{
            position: 'absolute',
            left: `${percent}%`,
            marginLeft: -6,
            width: 12,
            height: 12,
            borderRadius: '50%',
            backgroundColor: 'var(--color-accent)',
            boxShadow: 'var(--shadow-sm)',
            pointerEvents: 'none',
          }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          aria-label={label}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            cursor: disabled ? 'not-allowed' : 'pointer',
            margin: 0,
          }}
        />
      </div>
    </div>
  );
}

export default Slider;
