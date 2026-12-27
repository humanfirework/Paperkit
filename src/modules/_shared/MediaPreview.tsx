// src/modules/_shared/MediaPreview.tsx
// Global in-app preview overlay for images, audio and video files.
//
// Any component can call `openPreview(path, name)` (or `usePreview.getState()
// .open(...)`) without local state — <MediaPreviewHost /> is mounted once in
// the app shell. Files are streamed straight from disk through Tauri's
// `asset:` protocol (see `assetProtocol` in tauri.conf.json), so previewing
// never copies or re-encodes anything and works for converted outputs too.

import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Film, Image as ImageIcon, Music, X } from 'lucide-react';
import { fileAssetUrl, baseName, previewKindOf } from '../../lib/assetUrl';
import { openPath } from '../../lib/dialog';

export interface PreviewTarget {
  path: string;
  name: string;
}

interface PreviewState {
  target: PreviewTarget | null;
  open: (path: string, name?: string) => void;
  close: () => void;
}

export const usePreview = create<PreviewState>((set) => ({
  target: null,
  open: (path, name) =>
    set({ target: { path, name: name || baseName(path) } }),
  close: () => set({ target: null }),
}));

/** Open the global preview overlay for a file path. */
export const openPreview = (path: string, name?: string): void => {
  if (!path) return;
  usePreview.getState().open(path, name);
};

const KIND_ICON = {
  image: ImageIcon,
  audio: Music,
  video: Film,
} as const;

export default function MediaPreviewHost() {
  const target = usePreview((s) => s.target);
  const close = usePreview((s) => s.close);
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);

  // Reset the error flag whenever a different file is opened.
  useEffect(() => {
    setFailed(false);
  }, [target?.path]);

  // Close on Escape.
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [target, close]);

  const onBackdrop = useCallback(
    (e: ReactMouseEvent) => {
      if (e.target === e.currentTarget) close();
    },
    [close],
  );

  if (!target) return null;

  const kind = previewKindOf(target.path);
  const url = fileAssetUrl(target.path);
  const Icon = kind ? KIND_ICON[kind] : Film;

  const renderBody = () => {
    const noteStyle = { color: 'var(--color-text-muted)' } as const;
    if (!url) {
      return (
        <div
          className="flex flex-col items-center gap-2 px-6 py-12 text-center text-[13px]"
          style={noteStyle}
        >
          {t('preview.desktopOnly')}
        </div>
      );
    }
    if (!kind) {
      return (
        <div
          className="flex flex-col items-center gap-2 px-6 py-12 text-center text-[13px]"
          style={noteStyle}
        >
          {t('preview.unsupportedType')}
        </div>
      );
    }
    if (failed) {
      return (
        <div
          className="flex flex-col items-center gap-3 px-6 py-12 text-center text-[13px]"
          style={noteStyle}
        >
          <span>{t('preview.unplayable')}</span>
          <button
            type="button"
            onClick={() => void openPath(target.path)}
            className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--color-surface-2)]"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <ExternalLink size={13} />
            {t('preview.openExternal')}
          </button>
        </div>
      );
    }
    if (kind === 'image') {
      return (
        <div
          className="flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--color-bg)' }}
        >
          <img
            key={target.path}
            src={url}
            alt={target.name}
            className="max-h-[70vh] max-w-full rounded-[var(--radius-md)] object-contain"
            onError={() => setFailed(true)}
          />
        </div>
      );
    }
    if (kind === 'audio') {
      return (
        <div className="flex flex-col gap-4 px-6 py-7">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--color-accent-soft)' }}
            >
              <Music size={20} color="var(--color-accent)" />
            </span>
            <div className="min-w-0">
              <p
                className="truncate text-[14px] font-medium"
                style={{ color: 'var(--color-text)' }}
                title={target.name}
              >
                {target.name}
              </p>
              <p
                className="mt-0.5 text-[11px]"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                {t('preview.audioHint')}
              </p>
            </div>
          </div>
          <audio
            key={target.path}
            src={url}
            controls
            autoPlay
            className="w-full"
            onError={() => setFailed(true)}
          />
        </div>
      );
    }
    // video
    return (
      <div style={{ backgroundColor: '#000' }}>
        <video
          key={target.path}
          src={url}
          controls
          autoPlay
          playsInline
          className="max-h-[70vh] w-full bg-black"
          onError={() => setFailed(true)}
        />
      </div>
    );
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={target.name}
      className="fixed inset-0 z-[9500] flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.72)', backdropFilter: 'blur(4px)' }}
      onMouseDown={onBackdrop}
    >
      <div
        className="flex w-full max-w-[880px] flex-col overflow-hidden rounded-[var(--radius-lg)] border shadow-2xl"
        style={{
          backgroundColor: 'var(--color-surface-raised)',
          borderColor: 'var(--color-border)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center gap-2.5 border-b px-4 py-2.5"
          style={{ borderColor: 'var(--color-border-subtle)' }}
        >
          <Icon size={15} color="var(--color-accent)" className="shrink-0" />
          <span
            className="min-w-0 flex-1 truncate text-[13px] font-medium"
            style={{ color: 'var(--color-text)' }}
            title={target.path}
          >
            {target.name}
          </span>
          <button
            type="button"
            onClick={() => void openPath(target.path)}
            className="flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] transition-colors hover:bg-[var(--color-surface-2)]"
            style={{ color: 'var(--color-text-muted)' }}
            title={t('preview.openExternal')}
          >
            <ExternalLink size={13} />
            <span className="hidden sm:inline">{t('preview.openExternalShort')}</span>
          </button>
          <button
            type="button"
            onClick={close}
            aria-label={t('preview.close')}
            title={t('preview.close')}
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-2)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
        {/* Body */}
        <div className="min-h-0 flex-1 overflow-auto">{renderBody()}</div>
      </div>
    </div>,
    document.body,
  );
}