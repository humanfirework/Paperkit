// src/components/ui/index.ts
// Barrel exports for the Task 5.2 reusable UI kit.

export { default as Button } from './Button';
export type { ButtonProps, ButtonVariant, ButtonSize } from './Button';

export { MagneticButton } from './MagneticButton';

export { RollingNumber } from './RollingNumber';

export { Skeleton } from './Skeleton';

export { default as Card } from './Card';
export type { CardProps } from './Card';

export { default as Slider } from './Slider';
export type { SliderProps } from './Slider';

export { default as Input } from './Input';
export type { InputProps } from './Input';

export { default as SegmentedControl } from './SegmentedControl';
export type { SegmentedControlProps, SegmentedOption } from './SegmentedControl';

export { default as Tooltip } from './Tooltip';
export type { TooltipProps } from './Tooltip';

export { default as Spinner } from './Spinner';
export type { SpinnerProps } from './Spinner';

export { default as Modal } from './Modal';
export type { ModalProps } from './Modal';

export { default as EmptyState } from './EmptyState';
export type { EmptyStateProps } from './EmptyState';

export { default as ErrorCard } from './ErrorCard';
export type { ErrorCardProps } from './ErrorCard';

export { default as PasswordInput } from './PasswordInput';

export { default as Toast, useToast, toast } from './Toast';
export type { ToastItem, ToastType, ToastStore } from './Toast';

export { default as ErrorBoundary } from './ErrorBoundary';
export type { ErrorBoundaryProps } from './ErrorBoundary';
