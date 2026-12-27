import { motion, LayoutGroup, type Transition } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';

// src/components/ui/SegmentedControl.tsx
// Task 3.3 — iOS-style segmented control. The active segment's background
// slides between positions using a shared `layoutId` (spring physics), so
// tapping a different segment animates the highlight across.

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  /** When true, the segment is non-interactive and rendered greyed out. */
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** LayoutGroup id (keeps the layoutId unique when multiple controls coexist). */
  group?: string;
  /** Stretch the control to fill its container; each segment grows equally. */
  fullWidth?: boolean;
  className?: string;
  style?: CSSProperties;
}

const spring: Transition = { type: 'spring', stiffness: 300, damping: 26 };

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  group = 'segmented-active',
  fullWidth = false,
  className = '',
  style,
}: SegmentedControlProps<T>) {
  return (
    <LayoutGroup id={group}>
      <div
        className={className}
        style={{
          display: fullWidth ? 'flex' : 'inline-flex',
          width: fullWidth ? '100%' : undefined,
          padding: 2,
          backgroundColor: 'var(--color-surface-2)',
          borderRadius: 'var(--radius-md)',
          position: 'relative',
          ...style,
        }}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          const disabled = opt.disabled === true;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                onChange(opt.value);
              }}
              style={{
                position: 'relative',
                padding: '6px 12px',
                border: 'none',
                background: 'transparent',
                cursor: disabled ? 'not-allowed' : 'pointer',
                color: disabled
                  ? 'var(--color-text-subtle)'
                  : active
                    ? 'var(--color-text)'
                    : 'var(--color-text-muted)',
                opacity: disabled ? 0.5 : 1,
                fontSize: 'var(--text-sm)',
                fontWeight: active ? 600 : 400,
                borderRadius: 'var(--radius-sm)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                flex: fullWidth ? '1 1 auto' : undefined,
                whiteSpace: 'nowrap',
                zIndex: 1,
              }}
            >
              {active && (
                <motion.div
                  layoutId={group}
                  transition={spring}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'var(--color-surface)',
                    borderRadius: 'var(--radius-sm)',
                    boxShadow: 'var(--shadow-sm)',
                    zIndex: -1,
                  }}
                />
              )}
              {opt.icon}
              {opt.label}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

export default SegmentedControl;
