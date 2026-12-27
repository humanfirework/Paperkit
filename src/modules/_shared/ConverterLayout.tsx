import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EmptyState from './EmptyState';
import FileList from './FileList';
import ProgressBar, { type ProgressBarProps } from './ProgressBar';
import { useFileDrop } from './useFileDrop';
import { Button, ErrorCard, toast } from '../../components/ui';
import { spring } from '../../lib/motion';
import type { FileItem } from './types';

// src/modules/_shared/ConverterLayout.tsx
// Reusable skeleton every converter module sits inside: title + description,
// drag-drop zone, file list, side settings panel, footer start button +
// progress bar. Modules plug their own settings panel via the
// `settingsPanel` prop.

export interface ConverterLayoutProps {
  title: string;
  description?: string;
  /** <input type="file"> accept attribute hint. */
  accept?: string;
  onFiles: (files: File[]) => void;
  files: FileItem[];
  onRemove: (id: string) => void;
  onReorder?: (from: number, to: number) => void;
  /** Batch-delete the given ids (delegated to FileList). */
  onRemoveMany?: (ids: string[]) => void;
  /** Clear every queued file (delegated to FileList). */
  onClearAll?: () => void;
  settingsPanel?: ReactNode;
  onStart: () => void;
  onStartDisabled?: boolean;
  progress: Pick<ProgressBarProps, 'current' | 'total' | 'fileName' | 'status' | 'message'>;
  /** Reset progress to idle (used by the error card's dismiss button). */
  onProgressReset?: () => void;
  /** Optional picker button (open dialog). Rendered next to the drop zone. */
  pickerSlot?: ReactNode;
  /** When true, FileList renders skeleton rows instead of the empty/file list. */
  loading?: boolean;
}

export default function ConverterLayout({
  title,
  description,
  accept,
  onFiles,
  files,
  onRemove,
  onReorder,
  onRemoveMany,
  onClearAll,
  settingsPanel,
  onStart,
  onStartDisabled = false,
  progress,
  onProgressReset,
  pickerSlot,
  loading = false,
}: ConverterLayoutProps) {
  const { isDragging, bind } = useFileDrop({
    onFiles,
    accept: accept
      ? (file) => {
          const exts = accept
            .split(',')
            .map((s) => s.trim().toLowerCase().replace(/^\./, ''));
          const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
          return exts.includes(ext);
        }
      : undefined,
  });

  const { t } = useTranslation();

  // Push a toast when the conversion run reaches a terminal state.
  // The ref guards against re-firing on re-renders while status stays 'done'
  // or 'error' — we only notify on the transition itself.
  const lastStatus = useRef(progress.status);
  useEffect(() => {
    if (lastStatus.current === progress.status) return;
    const prev = lastStatus.current;
    lastStatus.current = progress.status;
    // Only notify when transitioning from a running state to a terminal one.
    if (prev === 'running' && progress.status === 'done') {
      toast.success(t('toast.convertComplete'));
    } else if (progress.status === 'error' && prev !== 'idle') {
      toast.error(t('toast.convertFailed'));
    }
  }, [progress.status, t]);

  return (
    <div className="mx-auto flex h-full w-full max-w-[1080px] flex-col gap-6 p-8">
      {/* Header */}
      <header className="flex flex-col gap-1">
        <h1
          className="text-[20px] font-semibold"
          style={{ color: 'var(--color-text)' }}
        >
          {title}
        </h1>
        {description && (
          <p
            className="text-[13px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {description}
          </p>
        )}
      </header>

      {/* Body: drop zone + settings */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Drop zone */}
          <motion.div
            {...bind}
            className="relative flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed px-6 py-10"
            animate={{
              scale: isDragging ? 1.01 : 1,
              borderColor: isDragging
                ? 'var(--color-accent)'
                : 'var(--color-border-strong)',
              backgroundColor: isDragging
                ? 'var(--color-accent-soft)'
                : 'var(--color-surface)',
            }}
            transition={spring}
          >
            {loading ? (
              <FileList files={files} onRemove={onRemove} loading />
            ) : files.length === 0 ? (
              <EmptyState />
            ) : (
              <FileList
                files={files}
                onRemove={onRemove}
                onReorder={onReorder}
                onRemoveMany={onRemoveMany}
                onClearAll={onClearAll}
              />
            )}
          </motion.div>

          {pickerSlot && (
            <div className="flex justify-end">{pickerSlot}</div>
          )}
        </div>

        {settingsPanel && (
          <aside
            className="w-full shrink-0 rounded-[var(--radius-lg)] border p-5 lg:sticky lg:top-0 lg:w-[300px]"
            style={{
              borderColor: 'var(--color-border-subtle)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {settingsPanel}
          </aside>
        )}
      </div>

      {/* Footer: progress + error card + start button */}
      <footer className="flex flex-col gap-3">
        <ProgressBar {...progress} />
        <AnimatePresence>
          {progress.status === 'error' && (
            <ErrorCard
              message={progress.message}
              onRetry={onStart}
              onDismiss={onProgressReset}
            />
          )}
        </AnimatePresence>
        <div className="flex justify-end">
          <Button
            variant="primary"
            size="md"
            loading={progress.status === 'running'}
            disabled={onStartDisabled}
            onClick={onStart}
            icon={<Play size={14} />}
          >
            {t('common.convert')}
          </Button>
        </div>
      </footer>
    </div>
  );
}
