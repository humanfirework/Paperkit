import { motion } from 'framer-motion';
import { AlertCircle, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/components/ui/ErrorCard.tsx
// Inline error banner with a red accent border, alert icon, message, retry
// button, and dismiss button. Spring entrance (y: 8 → 0, opacity 0 → 1).
// Used by ConverterLayout when a conversion run fails, giving the user an
// explicit retry / dismiss affordance next to the progress bar.

export interface ErrorCardProps {
  message?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

const SPRING = { type: 'spring' as const, stiffness: 320, damping: 26 };

const ErrorCard = ({
  message,
  onRetry,
  onDismiss,
}: ErrorCardProps) => {
  const { t } = useTranslation();
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={SPRING}
      className="flex items-start gap-3 rounded-[var(--radius-md)] border px-3 py-2.5"
      style={{
        borderColor: 'var(--color-error)',
        backgroundColor: 'rgba(220, 38, 38, 0.06)',
      }}
    >
      <span className="mt-0.5 shrink-0" style={{ color: 'var(--color-error)' }}>
        <AlertCircle size={16} />
      </span>

      <span
        className="min-w-0 flex-1 break-words text-[12px]"
        style={{ color: 'var(--color-text)' }}
      >
        {message ?? t('toast.convertFailed')}
      </span>

      <div className="flex shrink-0 items-center gap-1.5">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[12px] font-medium transition-colors duration-150"
            style={{
              color: 'var(--color-error)',
              backgroundColor: 'transparent',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor =
                'rgba(220, 38, 38, 0.10)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <RotateCcw size={13} />
            {t('common.retry')}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('common.dismiss')}
            title={t('common.dismiss')}
            className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-150"
            style={{ color: 'var(--color-text-muted)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-surface-2)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>
    </motion.div>
  );
};

export default ErrorCard;
