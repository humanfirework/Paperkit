import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { toast } from './Toast';

// src/components/ui/ErrorBoundary.tsx
// Top-level error boundary. Wraps the app's render tree so a render-time
// exception in any route/module surfaces a friendly recovery card instead of
// a white screen. The error is also pushed to the global Toast stack so the
// user gets a non-blocking notification even if they navigate away.
//
// React 19 still does not ship a hooks-based error boundary, so this stays
// as a class component (the officially supported form).

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** Optional label shown above the error (e.g. route name for diagnostics). */
  label?: string;
  /** Custom fallback renderer; receives the error + a reset callback. */
  fallback?: (error: Error, reset: () => void) => ReactNode;
  /** Called for every caught error (logging / telemetry hook). */
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundaryInner extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('[ErrorBoundary] caught:', error, info);
    this.props.onError?.(error, info);
    // Non-blocking notification so the user notices even from another route.
    try {
      toast.error(error.message || 'Render error', 6000);
    } catch {
      // Toast store may not be ready in rare boot paths; swallow.
    }
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);
    return <DefaultFallback error={error} label={this.props.label} onReset={this.reset} />;
  }
}

interface DefaultFallbackProps {
  error: Error;
  label?: string;
  onReset: () => void;
}

const DefaultFallback = ({ error, label, onReset }: DefaultFallbackProps) => {
  const { t } = useTranslation();
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex h-full w-full items-center justify-center p-8"
    >
      <div
        className="flex max-w-md flex-col items-center gap-3 rounded-[var(--radius-xl)] border p-6 text-center"
        style={{
          borderColor: 'var(--color-error)',
          backgroundColor: 'var(--color-surface)',
        }}
      >
        <span
          className="flex h-12 w-12 items-center justify-center rounded-full"
          style={{ backgroundColor: 'rgba(220, 38, 38, 0.10)', color: 'var(--color-error)' }}
        >
          <AlertTriangle size={22} />
        </span>
        <div className="text-[15px] font-semibold" style={{ color: 'var(--color-text)' }}>
          {t('common.renderErrorTitle', { defaultValue: 'Something went wrong' })}
        </div>
        {label && (
          <div className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--color-text-subtle)' }}>
            {label}
          </div>
        )}
        <div
          className="max-h-[120px] w-full overflow-auto rounded-[var(--radius-md)] p-2 text-left text-[11px]"
          style={{
            backgroundColor: 'var(--color-surface-sunken)',
            color: 'var(--color-text-muted)',
            fontFamily: 'var(--font-mono, ui-monospace, monospace)',
          }}
        >
          {error.message}
        </div>
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-1.5 rounded-[var(--radius-md)] px-3 py-1.5 text-[13px] font-medium transition-colors"
          style={{
            color: 'var(--color-accent-contrast)',
            backgroundColor: 'var(--color-accent)',
          }}
        >
          <RotateCcw size={13} />
          {t('common.retry', { defaultValue: 'Retry' })}
        </button>
      </div>
    </motion.div>
  );
};

const ErrorBoundary = (props: ErrorBoundaryProps) => (
  <ErrorBoundaryInner {...props} />
);

export default ErrorBoundary;
