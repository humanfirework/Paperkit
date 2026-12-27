import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { open, openPath } from '../../lib/dialog';
import { FolderOpen, Info, Music, Play } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import { useConversion } from '../_shared/useConversion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';
import { dirOf, resolveOutputDir, useOutputDir } from '../_shared/outputDir';
import { readLastInputDir, rememberInputPath } from '../_shared/outputDir';
import { hydrateSizesInto } from '../_shared/fileSizes';
import { openPreview } from '../_shared/MediaPreview';
import type { FileItem } from '../_shared/types';

// src/modules/ncm-decryptor/NcmDecryptorPage.tsx
// Decrypt .ncm (NetEase Cloud Music encrypted) files to MP3 / FLAC.
// Delegates decryption to the Rust `convert_ncm` Tauri command; the backend
// restores the original MP3 / FLAC stream bit-exactly (see converters/ncm.rs),
// so the output format is auto-detected instead of user-selected.

/** Matches `converters::ncm::NcmResult` from the Rust backend. */
interface NcmResult {
  input: string;
  output: string;
  format: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  has_cover: boolean;
}

const fileToItem = (file: File, pathMissingError: string): FileItem => {
  const path = (file as File & { path?: string }).path ?? '';
  return {
    id: `${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    path,
    size: file.size,
    status: 'pending',
    error: path ? undefined : pathMissingError,
  };
};

const pathToItem = (path: string): FileItem => ({
  id: path,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
});

export default function NcmDecryptorPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [outputDir, setOutputDir] = useOutputDir('ncm-decryptor');
  const [results, setResults] = useState<{ path: string; ok: boolean; error?: string }[]>([]);

  const { progress, isRunning, run } = useConversion();

  const addPaths = useCallback((paths: string[]) => {
    const incoming = paths
      .filter((p) => p.toLowerCase().endsWith('.ncm'))
      .map(pathToItem);
    if (incoming.length === 0) return;
    let fresh: FileItem[] = [];
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.path));
      fresh = incoming.filter((f) => !existing.has(f.path));
      return fresh.length > 0 ? [...prev, ...fresh] : prev;
    });
    // Fill real sizes after the queued state update commits (path-only items
    // start at 0 and would otherwise show "0 B").
    queueMicrotask(() => {
      if (fresh.length > 0) void hydrateSizesInto(fresh, setFiles);
    });
  }, []);

  const addFiles = useCallback((dropped: File[]) => {
    const items = dropped
      .filter((f) => f.name.toLowerCase().endsWith('.ncm'))
      .map((f) => fileToItem(f, t('common.pathMissingButton', { button: t('modules.ncm-decryptor.selectFiles') })));
    if (items.length > 0) {
      setFiles((prev) => [...prev, ...items]);
    }
  }, [t]);

  // Tauri production drag/drop — receives absolute paths.
  useTauriFileDrop({ onPaths: addPaths });

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const pickNcmFiles = useCallback(async () => {
    try {
      const selected = await open({
        multiple: true,
        defaultPath: readLastInputDir('ncm-decryptor') || undefined,
        filters: [{ name: t('fileFilters.ncm'), extensions: ['ncm'] }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.length > 0) rememberInputPath('ncm-decryptor', paths[0]);
      addPaths(paths);
    } catch {
      // Dialog unavailable (browser dev) — silent.
    }
  }, [addPaths, t]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({
        directory: true,
        defaultPath: outputDir || undefined,
      });
      if (typeof dir === 'string') setOutputDir(dir);
    } catch {
      // Silent.
    }
  }, [outputDir, setOutputDir]);

  const onStart = useCallback(async () => {
    const targetDir = resolveOutputDir(outputDir, files);
    if (files.length === 0 || !targetDir) return;
    setResults([]);

    const collected: { path: string; ok: boolean; error?: string }[] = [];

    for (const file of files) {
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? { ...f, status: 'processing' } : f)),
      );
      const res = await run({
        method: 'convert.ncm',
        params: {
          ncm_path: file.path,
          output_dir: targetDir,
          output_format: null,
        },
      });
      const result = res.result as NcmResult | undefined;
      const ok = res.ok && !!result?.output;
      const outPath = result?.output ?? '';
      collected.push({ path: outPath, ok, error: res.error });
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? {
                ...f,
                status: ok ? 'done' : 'error',
                error: ok ? undefined : res.error,
                outputPath: ok ? outPath : undefined,
              }
            : f,
        ),
      );
    }

    setResults(collected.filter((r) => r.ok && r.path));
  }, [files, outputDir, run]);

  const startDisabled = files.length === 0 || isRunning;
  const successCount = useMemo(() => results.length, [results]);

  const settingsPanel = (
    <div className="flex flex-col gap-4">
      <div>
        <p
          className="mb-2 text-[12px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.ncm-decryptor.outputFormat')}
        </p>
        <div
          className="flex items-start gap-2 rounded-[var(--radius-md)] border px-2.5 py-2"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
          }}
        >
          <Info size={14} color="var(--color-accent)" className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p
              className="text-[12px] font-medium"
              style={{ color: 'var(--color-text)' }}
            >
              {t('modules.ncm-decryptor.outputFormatAuto')}
            </p>
            <p
              className="mt-1 text-[11px] leading-relaxed"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {t('modules.ncm-decryptor.outputFormatHint')}
            </p>
          </div>
        </div>
      </div>

      <div>
        <p
          className="mb-2 text-[12px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.ncm-decryptor.outputDir')}
        </p>
        <button
          type="button"
          onClick={pickOutputDir}
          className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px] transition-colors duration-150"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
          }}
        >
          <FolderOpen size={14} color="var(--color-accent)" />
          <span className="truncate">
            {outputDir || t('common.selectDirSameSource')}
          </span>
        </button>
      </div>

      {successCount > 0 && (
        <div
          className="rounded-[var(--radius-md)] border p-2.5"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
          }}
        >
          <p
            className="mb-1.5 text-[12px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            {t('modules.ncm-decryptor.decryptDone', { count: successCount })}
          </p>
          <ul className="flex flex-col gap-1.5">
            {results.map((r, i) => (
              <li
                key={`${r.path}-${i}`}
                className="flex items-center gap-2 text-[11px]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <Music size={12} color="var(--color-success)" className="shrink-0" />
                <span className="min-w-0 flex-1 truncate" title={r.path}>
                  {basename(r.path)}
                </span>
                <button
                  type="button"
                  onClick={() => openPreview(r.path, basename(r.path))}
                  className="flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 transition-colors duration-150 hover:bg-[var(--color-surface-3)]"
                  style={{ color: 'var(--color-accent)' }}
                  title={t('modules.ncm-decryptor.listen')}
                >
                  <Play size={11} />
                  {t('modules.ncm-decryptor.listenShort')}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              const dir = dirOf(results[0]?.path ?? '');
              if (dir) void openPath(dir);
            }}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-3)]"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
            }}
          >
            <FolderOpen size={13} />
            {t('common.openOutputDir')}
          </button>
        </div>
      )}
    </div>
  );

  const pickerSlot = (
    <button
      type="button"
      onClick={pickNcmFiles}
      className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] font-medium transition-colors duration-150"
      style={{
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface-2)',
        color: 'var(--color-text)',
      }}
    >
      <FolderOpen size={13} color="var(--color-accent)" />
      {t('modules.ncm-decryptor.selectFiles')}
    </button>
  );

  return (
    <ConverterLayout
      title={t('modules.ncm-decryptor.title')}
      description={t('modules.ncm-decryptor.pageDesc')}
      accept=".ncm"
      onFiles={addFiles}
      files={files}
      onRemove={handleRemove}
      onClearAll={() => setFiles([])}
      settingsPanel={settingsPanel}
      onStart={onStart}
      onStartDisabled={startDisabled}
      progress={{
        current: progress.current,
        total: progress.total || files.length,
        fileName: progress.fileName,
        status: progress.status,
        message: progress.message,
      }}
      pickerSlot={pickerSlot}
    />
  );
}