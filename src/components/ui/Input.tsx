import { motion } from 'framer-motion';
import { useState, type CSSProperties, type ReactNode } from 'react';

// src/components/ui/Input.tsx
// Task 3.3 — Text input with a floating label. The label sits inside the
// field at rest and floats up + scales down when focused or filled. The
// border switches to the accent colour on focus.

export interface InputProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  icon?: ReactNode;
  suffix?: ReactNode;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Accessible name; defaults to `label`. */
  ariaLabel?: string;
}

export function Input({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  icon,
  suffix,
  disabled = false,
  className = '',
  style,
  ariaLabel,
}: InputProps) {
  const [focused, setFocused] = useState(false);
  const floated = focused || value.length > 0;

  return (
    <div className={className} style={{ position: 'relative', height: 48, ...style }}>
      <motion.label
        animate={{
          y: floated ? -10 : 0,
          scale: floated ? 0.8 : 1,
          color: focused ? 'var(--color-accent)' : 'var(--color-text-subtle)',
        }}
        transition={{ type: 'spring', stiffness: 300, damping: 26 }}
        style={{
          position: 'absolute',
          left: 12,
          top: 14,
          pointerEvents: 'none',
          transformOrigin: 'left center',
          zIndex: 1,
        }}
      >
        {label}
      </motion.label>
      {icon && (
        <span
          style={{
            position: 'absolute',
            left: 12,
            top: 14,
            display: 'inline-flex',
            pointerEvents: 'none',
          }}
        >
          {icon}
        </span>
      )}
      <input
        type={type}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={floated ? placeholder : ''}
        aria-label={ariaLabel ?? label}
        style={{
          width: '100%',
          height: 48,
          padding: '0 12px',
          paddingTop: 18,
          borderRadius: 'var(--radius-md)',
          border: `1px solid ${focused ? 'var(--color-accent)' : 'var(--color-border)'}`,
          backgroundColor: 'var(--color-surface)',
          color: 'var(--color-text)',
          fontSize: 'var(--text-base)',
          outline: 'none',
          opacity: disabled ? 0.5 : 1,
          cursor: disabled ? 'not-allowed' : 'text',
        }}
      />
      {suffix && (
        <div style={{ position: 'absolute', right: 8, top: 12 }}>{suffix}</div>
      )}
    </div>
  );
}

export default Input;
