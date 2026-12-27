import { forwardRef, type CSSProperties, type ReactNode } from 'react';
import Spinner from './Spinner';

// src/components/ui/Button.tsx
// Three variants (primary / secondary / ghost) at three heights.
//
// The previous implementation translated the button ±2px following the
// cursor ("magnetic hover"). On a desktop utility that reads as a gimmick
// and fights with fast pointer movement, so hover is now a plain 150ms
// colour transition.

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  children?: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  type?: 'button' | 'submit' | 'reset';
  icon?: ReactNode;
  /** Accessible label / tooltip text. */
  'aria-label'?: string;
  title?: string;
}

const SIZE_HEIGHT: Record<ButtonSize, number> = { sm: 28, md: 34, lg: 40 };
const SIZE_PADDING: Record<ButtonSize, number> = { sm: 10, md: 14, lg: 18 };
const SIZE_FONT: Record<ButtonSize, string> = {
  sm: 'var(--text-xs)',
  md: 'var(--text-sm)',
  lg: 'var(--text-base)',
};

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-accent)] text-[var(--color-accent-contrast)] hover:bg-[var(--color-accent-hover)]',
  secondary:
    'bg-[var(--color-surface)] text-[var(--color-text)] border border-[var(--color-border)] hover:bg-[var(--color-hover)]',
  ghost:
    'bg-transparent text-[var(--color-text)] hover:bg-[var(--color-hover)]',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    children,
    onClick,
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    className = '',
    style,
    type = 'button',
    icon,
    'aria-label': ariaLabel,
    title,
  },
  ref,
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      disabled={isDisabled}
      aria-label={ariaLabel}
      title={title}
      className={`mf-button inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-medium transition-colors duration-150 ${VARIANT_CLASS[variant]} ${className}`}
      style={{
        height: SIZE_HEIGHT[size],
        padding: `0 ${SIZE_PADDING[size]}px`,
        fontSize: SIZE_FONT[size],
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: isDisabled ? 0.5 : 1,
        ...style,
      }}
    >
      {loading ? <Spinner size={14} /> : icon}
      {children}
    </button>
  );
});

Button.displayName = 'Button';

export default Button;
export { Button };
