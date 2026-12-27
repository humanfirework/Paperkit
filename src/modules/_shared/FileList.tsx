import { useMemo, useRef, useState, type DragEvent } from 'react';
import { motion, useMotionValue } from 'framer-motion';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Eye,
  GripVertical,
  Loader2,
  Play,
  Trash2,
  XSquare,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { baseName, fileAssetUrl, previewKindOf } from '../../lib/assetUrl';
import { Skeleton } from '../../components/ui';
import { openPreview } from './MediaPreview';
import type { FileItem } from './types';

// src/modules/_shared/FileList.tsx
// Task 3.2 — Virtualized file list with iOS-style swipe-to-delete rows.
// Uses @tanstack/react-virtual so 1000+ files scroll at 60fps (only visible
// rows mount, fixed 56px height). Each row is a motion.div draggable on x;
// dragging left past -80px reveals a red "delete" action behind it. The
// batch-selection toolbar (select all / delete selected / clear all) and the
// stagger entrance animation are preserved. Optional HTML5 drag-reordering
// via a grip handle is still supported when `onReorder` is supplied.

interface FileListProps {
  files: FileItem[];
  onRemove: (id: string) => void;
  onReorder?: (from: number, to: number) => void;
  /** Batch-delete the given ids. Falls back to looping onRemove when absent. */
  onRemoveMany?: (ids: string[]) => void;
  /** Clear every file. Falls back to looping onRemove when absent. */
  onClearAll?: () => void;
  /** When true, renders animated skeleton rows instead of the file list. */
  loading?: boolean;
}

const ROW_HEIGHT = 56;
const SWIPE_THRESHOLD = -80;

const STATUS_ICON = {
  pending: <CircleDashed size={14} style={{ color: 'var(--color-text-subtle)' }} />,
  processing: <Loader2 size={14} className="animate-spin" />,
  done: <CheckCircle2 size={14} color="var(--color-success)" />,
  error: <AlertCircle size={14} color="var(--color-error)" />,
} as const;

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

export default function FileList({
  files,
  onRemove,
  onReorder,
  onRemoveMany,
  onClearAll,
  loading = false,
}: FileListProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: files.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 5,
  });

  // Derive the effective selection, dropping ids that no longer exist in the
  // file list (e.g. after a batch delete).
  const visibleIds = useMemo(() => new Set(files.map((f) => f.id)), [files]);
  const effectiveSelected = useMemo(() => {
    if (selected.size === 0) return selected;
    let changed = false;
    const next = new Set<string>();
    for (const id of selected) {
      if (visibleIds.has(id)) next.add(id);
      else changed = true;
    }
    return changed ? next : selected;
  }, [selected, visibleIds]);

  const allSelected =
    files.length > 0 && effectiveSelected.size === files.length;
  const someSelected = effectiveSelected.size > 0;

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(files.map((f) => f.id)));
    }
  };

  const handleDeleteSelected = () => {
    const ids = Array.from(effectiveSelected);
    if (ids.length === 0) return;
    if (onRemoveMany) {
      onRemoveMany(ids);
    } else {
      ids.forEach(onRemove);
    }
    setSelected(new Set());
  };

  const handleClearAll = () => {
    if (onClearAll) {
      onClearAll();
    } else {
      files.forEach((f) => onRemove(f.id));
    }
    setSelected(new Set());
  };

  if (loading) {
    return (
      <div
        className="w-full overflow-auto rounded-[var(--radius-md)]"
        style={{ maxHeight: '60vh' }}
      >
        <div className="flex flex-col gap-0.5 p-0.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <FileListSkeletonRow key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (files.length === 0) return null;

  // Native HTML5 drag-reordering state (only used when onReorder is supplied).
  let draggingIndex: number | null = null;
  const handleDragStart = (index: number) => {
    draggingIndex = index;
  };
  const handleDragOver = (e: DragEvent, index: number) => {
    if (draggingIndex === null || draggingIndex === index) return;
    e.preventDefault();
  };
  const handleDrop = (e: DragEvent, index: number) => {
    e.preventDefault();
    if (draggingIndex === null || draggingIndex === index || !onReorder) return;
    onReorder(draggingIndex, index);
    draggingIndex = null;
  };

  const items = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();

  return (
    <div className="flex w-full flex-col gap-2">
      {/* Batch operations toolbar */}
      <div
        className="flex items-center justify-between rounded-[var(--radius-md)] border px-3 py-1.5"
        style={{
          borderColor: 'var(--color-border)',
          backgroundColor: 'var(--color-surface)',
        }}
      >
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected && !allSelected;
            }}
            onChange={toggleAll}
            style={{ accentColor: 'var(--color-accent)' }}
            aria-label={t('common.selectAll')}
          />
          <span
            className="text-[12px] font-medium"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {someSelected
              ? `${t('common.deleteSelected')} (${effectiveSelected.size})`
              : t('common.selectAll')}
          </span>
        </label>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDeleteSelected}
            disabled={!someSelected}
            className="flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium transition-colors duration-150 disabled:opacity-40"
            style={{ color: 'var(--color-error)' }}
            onMouseEnter={(e) => {
              if (someSelected)
                e.currentTarget.style.backgroundColor =
                  'rgba(220, 38, 38, 0.10)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <XSquare size={13} />
            {t('common.deleteSelected')}
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium transition-colors duration-150"
            style={{ color: 'var(--color-text-muted)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--color-surface-2)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <Trash2 size={13} />
            {t('common.clearAll')}
          </button>
        </div>
      </div>

      {/* Virtualized list */}
      <div
        ref={parentRef}
        className="w-full overflow-auto rounded-[var(--radius-md)]"
        style={{ maxHeight: '60vh' }}
      >
        <motion.div
          style={{ height: totalSize, position: 'relative', width: '100%' }}
          initial="initial"
          animate="animate"
          variants={staggerContainer}
        >
          {items.map((virtualRow) => {
            const file = files[virtualRow.index];
            const isSelected = effectiveSelected.has(file.id);
            return (
              <div
                key={file.id}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: ROW_HEIGHT,
                  transform: `translateY(${virtualRow.start}px)`,
                }}
              >
                <motion.div variants={staggerItem} style={{ height: '100%' }}>
                  <FileRow
                    file={file}
                    selected={isSelected}
                    reorderable={!!onReorder}
                    onToggle={() => toggleOne(file.id)}
                    onRemove={() => onRemove(file.id)}
                    onDragStart={() => handleDragStart(virtualRow.index)}
                    onDragOver={(e) => handleDragOver(e, virtualRow.index)}
                    onDrop={(e) => handleDrop(e, virtualRow.index)}
                    ariaLabel={file.name}
                    removeLabel={t('common.remove')}
                  />
                </motion.div>
              </div>
            );
          })}
        </motion.div>
      </div>
    </div>
  );
}

interface FileRowProps {
  file: FileItem;
  selected: boolean;
  reorderable: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
  ariaLabel: string;
  removeLabel: string;
}

// Skeleton placeholder row mirroring FileRow's layout: checkbox + circular
// icon + filename/size bars + status bar. Same height & padding so the
// loading state matches the real list visually.
function FileListSkeletonRow() {
  return (
    <div
      className="flex items-center gap-3 rounded-[var(--radius-md)] border px-3"
      style={{
        height: ROW_HEIGHT,
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface)',
      }}
    >
      <Skeleton width={14} height={14} borderRadius={2} className="shrink-0" />
      <Skeleton width={32} height={32} borderRadius="50%" className="shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Skeleton width="55%" height={13} />
        <Skeleton width="30%" height={11} />
      </div>
      <Skeleton width={40} height={14} className="shrink-0" />
    </div>
  );
}

function FileRow({
  file,
  selected,
  reorderable,
  onToggle,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  ariaLabel,
  removeLabel,
}: FileRowProps) {
  const { t } = useTranslation();
  const x = useMotionValue(0);
  const [thumbFailed, setThumbFailed] = useState(false);

  // Preview target: once a row is done and reports its output path, the
  // preview button opens the *result*; otherwise it previews the input file
  // (images / audio / video only — unknown types like .ncm have no button).
  const resultKind =
    file.status === 'done' && file.outputPath
      ? previewKindOf(file.outputPath)
      : null;
  const inputKind = previewKindOf(file.path || file.name);
  const previewTarget =
    resultKind && file.outputPath ? file.outputPath : inputKind ? file.path : '';
  const previewKind = resultKind ?? inputKind;
  const isResultPreview = !!resultKind;
  const canPreview = !!previewTarget && !!previewKind;
  const openPreviewNow = () => openPreview(previewTarget, baseName(previewTarget));

  const thumbSrc =
    file.thumbnail ??
    (!thumbFailed && inputKind === 'image' ? fileAssetUrl(file.path) : null);
  const sizeText = file.size > 0 ? formatSize(file.size) : '';
  const metaText = [sizeText, file.error].filter(Boolean).join(' · ');

  return (
    <div
      style={{ position: 'relative', height: ROW_HEIGHT, width: '100%' }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {/* Delete action revealed by swiping left */}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          height: ROW_HEIGHT,
          width: -SWIPE_THRESHOLD,
          border: 'none',
          backgroundColor: 'var(--color-error)',
          color: '#ffffff',
          fontSize: 'var(--text-xs)',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 'var(--space-1)',
          borderTopRightRadius: 'var(--radius-md)',
          borderBottomRightRadius: 'var(--radius-md)',
        }}
      >
        <Trash2 size={14} />
        {removeLabel}
      </button>

      {/* Foreground row — draggable on x for swipe-to-delete. Background
       * colour must be opaque so it covers the red delete action behind. */}
      <motion.div
        drag="x"
        style={{
          x,
          height: ROW_HEIGHT,
          touchAction: 'pan-y',
          backgroundColor: selected
            ? 'var(--color-accent-soft)'
            : 'var(--color-surface)',
          borderColor: selected
            ? 'var(--color-accent)'
            : 'var(--color-border)',
        }}
        dragConstraints={{ left: SWIPE_THRESHOLD, right: 0 }}
        dragElastic={0.2}
        transition={{ type: 'spring', stiffness: 300, damping: 26 }}
        className="flex items-center gap-3 rounded-[var(--radius-md)] border px-3"
      >
        {/* Reorder grip (native HTML5 DnD). stopPropagation so the framer
         * swipe doesn't start when grabbing the grip. */}
        {reorderable && (
          <span
            draggable
            onDragStart={onDragStart}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex shrink-0 cursor-grab items-center"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            <GripVertical size={14} />
          </span>
        )}

        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{ accentColor: 'var(--color-accent)' }}
          aria-label={ariaLabel}
        />

        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)]"
          style={{
            backgroundColor: 'var(--color-surface-2)',
            cursor: canPreview && previewKind === 'image' ? 'pointer' : undefined,
          }}
          onClick={
            canPreview && previewKind === 'image'
              ? (e) => {
                  e.stopPropagation();
                  openPreviewNow();
                }
              : undefined
          }
          onPointerDown={(e) => e.stopPropagation()}
        >
          {thumbSrc ? (
            <img
              src={thumbSrc}
              alt=""
              loading="lazy"
              draggable={false}
              className="h-full w-full object-cover"
              onError={() => setThumbFailed(true)}
            />
          ) : (
            <span
              className="text-[10px] font-semibold uppercase"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {file.name.split('.').pop()?.slice(0, 3) ?? '?'}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <span
            className="truncate text-[13px] font-medium"
            style={{ color: 'var(--color-text)' }}
          >
            {file.name}
          </span>
          <span
            className="truncate text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            {metaText}
          </span>
        </div>

        {canPreview && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openPreviewNow();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            title={isResultPreview ? t('preview.result') : t('preview.preview')}
            aria-label={isResultPreview ? t('preview.result') : t('preview.preview')}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-2)]"
            style={{
              color: isResultPreview
                ? 'var(--color-accent)'
                : 'var(--color-text-muted)',
            }}
          >
            {previewKind === 'image' ? <Eye size={15} /> : <Play size={15} />}
          </button>
        )}

        <span
          className="shrink-0"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {STATUS_ICON[file.status]}
        </span>
      </motion.div>
    </div>
  );
}
