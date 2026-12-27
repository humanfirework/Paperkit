import { Loader2 } from 'lucide-react';

// src/components/ui/Spinner.tsx
// Thin wrapper around lucide's Loader2 with animate-spin. Use as a loading
// indicator inside buttons, lists, or full-area placeholders.

export interface SpinnerProps {
  size?: number;
  /** Override colour (defaults to currentColor). */
  color?: string;
  className?: string;
}

const Spinner = ({
  size = 16,
  color,
  className = '',
}: SpinnerProps) => (
  <Loader2
    size={size}
    color={color}
    className={`animate-spin ${className}`}
    aria-label="loading"
  />
);

export default Spinner;
