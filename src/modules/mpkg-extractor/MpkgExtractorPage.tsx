import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open, openPath } from '../../lib/dialog';
import { useTauriFileDrop } from '../_shared/useTauriFileDrop';
import {
  dirOf,
  readLastInputDir,
  rememberInputPath,
  resolveOutputDir,
  useOutputDir,
} from '../_shared/outputDir';
import { hydrateSizesInto } from '../_shared/fileSizes';
import { openPreview } from '../_shared/MediaPreview';
import { Eraser, FilePlus2, FolderOpen, Film, Play } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import type { FileItem, FileStatus, ProgressInfo } from '../_shared/types';

// src/modules/mpkg-extractor/MpkgExtractorPage.tsx
// Drag .mpkg → pick output dir → invoke `extract_mpkg` batch command → list
// the extracted MP4 paths in the settings panel.

/** Matches `converters::mpkg::MpkgResult` from the Rust backend. */
interface MpkgResultEntry {
  input: string;
  output: string;
  size: number;
  method: string;
}

interface ConvertProgress {
  current?: number;
  total?: number;
  message?: string;
}

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const basename = (p: string): string => p.split(/[\\/]/).pop() ?? p;

const uid = (): string => Math.random().toString(36).slice(2, 9);

const makeItemFromFile = (file: File): FileItem => {
  const path = (file as unknown as { path?: string }).path ?? '';
  return {
    id: `${file.name}-${file.size}-${uid()}`,
    name: file.name,
    path,
    size: file.size,
    status: 'pending',
  };
};

const makeItemFromPath = (path: string): FileItem => ({
  id: `${path}-${uid()}`,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
});

const INITIAL_PROGRESS: ProgressInfo = { current: 0, total: 0, status: 'idle' };

export default function MpkgExtractorPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [outputDir, setOutputDir] = useOutputDir('mpkg-extractor');
  const [outputs, setOutputs] = useState<string[]>([]);
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL_PROGRESS);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let un: UnlistenFn | null = null;
    listen<ConvertProgress>('convert://progress', (e) => {
      if (cancelled) return;
      setProgress((p) => ({
        ...p,
        current: e.payload.current ?? p.current,
        total: e.payload.total ?? p.total,
        message: e.payload.message ?? p.message,
        status: 'running',
      }));
    })
      .then((fn) => {
        un = fn;
        if (cancelled) fn();
      })
      .catch(() => {
        // browser dev — ignore
      });
    return () => {
      cancelled = true;
      un?.();
    };
  }, []);

  const setFileStatus = useCallback(
    (id: string, status: FileStatus, error?: string, outputPath?: string) => {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === id
            ? { ...f, status, error, ...(outputPath ? { outputPath } : {}) }
            : f,
        ),
      );
    },
    [],
  );

  const addPaths = useCallback((paths: string[]) => {
    const incoming = paths
      .filter((p) => /\.mpkg$/i.test(p))
      .map(makeItemFromPath);
    if (incoming.length === 0) return;
    let fresh: FileItem[] = [];
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.path));
      fresh = incoming.filter((f) => !existing.has(f.path));
      return fresh.length > 0 ? [...prev, ...fresh] : prev;
    });
    queueMicrotask(() => {
      if (fresh.length > 0) void hydrateSizesInto(fresh, setFiles);
    });
  }, []);

  useTauriFileDrop({ onPaths: addPaths });

  const handleFiles = useCallback((incoming: File[]) => {
    const items = incoming
      .filter((f) => /\.mpkg$/i.test(f.name))
      .map(makeItemFromFile);
    if (items.length > 0) setFiles((prev) => [...prev, ...items]);
  }, []);

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleClear = useCallback(() => {
    setFiles([]);
    setOutputs([]);
    setProgress(INITIAL_PROGRESS);
  }, []);

  const pickFiles = useCallback(async () => {
    try {
      const result = await open({
        multiple: true,
        defaultPath: readLastInputDir('mpkg-extractor') || undefined,
        filters: [{ name: t('fileFilters.mpkg'), extensions: ['mpkg'] }],
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      if (paths.length > 0) rememberInputPath('mpkg-extractor', paths[0]);
      addPaths(paths);
    } catch {
      // ignore
    }
  }, [addPaths, t]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({
        directory: true,
        multiple: false,
        defaultPath: outputDir || undefined,
      });
      if (typeof dir === 'string' && dir.length > 0) setOutputDir(dir);
    } catch {
      // ignore
    }
  }, [outputDir, setOutputDir]);

  const handleStart = useCallback(async () => {
    if (files.length === 0 || isRunning) return;
    // Empty picker = same directory as the first queued .mpkg (same rule
    // as image/video/audio modules).
    const targetDir = resolveOutputDir(outputDir, files);
    if (!targetDir) {
      setProgress({
        current: 0,
        total: 0,
        status: 'error',
        message: t('common.outputFirst'),
      });
      return;
    }
    setIsRunning(true);
    setOutputs([]);
    setProgress({
      current: 0,
      total: files.length,
      fileName: files[0]?.name,
      message: t('common.preparing'),
      status: 'running',
    });

    // Collect valid file paths; mark pathless files as errored.
    const validFiles: FileItem[] = [];
    for (const f of files) {
      if (!f.path) {
        setFileStatus(f.id, 'error', t('common.missingPath'));
      } else {
        validFiles.push(f);
        setFileStatus(f.id, 'processing');
      }
    }

    if (validFiles.length === 0) {
      setProgress((p) => ({ ...p, status: 'error', message: t('common.noValidFiles') }));
      setIsRunning(false);
      return;
    }

    const inputs = validFiles.map((f) => f.path);

    try {
      const results = await invoke<MpkgResultEntry[]>('extract_mpkg', {
        inputs,
        outputDir: targetDir,
      });

      // Map results back to file items by matching the input path.
      const outputByInput = new Map(results.map((r) => [r.input, r.output]));
      const collected: string[] = [];
      let succeeded = 0;
      for (const f of validFiles) {
        const out = outputByInput.get(f.path);
        if (out) {
          succeeded += 1;
          collected.push(out);
          setFileStatus(f.id, 'done', undefined, out);
        } else {
          setFileStatus(f.id, 'error', t('common.mp4NotFound'));
        }
      }

      setOutputs(collected);
      setProgress((p) => ({
        ...p,
        current: files.length,
        total: files.length,
        message:
          succeeded === validFiles.length
            ? t('modules.mpkg-extractor.extractDone', { count: collected.length })
            : t('modules.mpkg-extractor.extractPartial', { succeeded, total: validFiles.length, count: collected.length }),
        status: succeeded === validFiles.length ? 'done' : 'error',
      }));
    } catch (err) {
      const msg = errMessage(err);
      for (const f of validFiles) setFileStatus(f.id, 'error', msg);
      setProgress((p) => ({
        ...p,
        current: files.length,
        total: files.length,
        message: msg,
        status: 'error',
      }));
    } finally {
      setIsRunning(false);
    }
  }, [files, isRunning, outputDir, setFileStatus, t]);

  return (
    <ConverterLayout
      title={t('modules.mpkg-extractor.title')}
      description={t('modules.mpkg-extractor.pageDesc')}
      accept=".mpkg"
      onFiles={handleFiles}
      files={files}
      onRemove={handleRemove}
      onStart={handleStart}
      onStartDisabled={files.length === 0 || isRunning}
      progress={progress}
      settingsPanel={
        <div className="flex flex-col gap-4">
          <h2
            className="text-[13px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {t('common.outputSettings')}
          </h2>

          <div className="flex flex-col gap-1.5">
            <span
              className="text-[12px] font-medium"
              style={{ color: 'var(--color-text)' }}
            >
              {t('common.outputDir')}
            </span>
            <button
              type="button"
              onClick={pickOutputDir}
              className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] transition-colors duration-150"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
            >
              <FolderOpen size={14} color="var(--color-text-muted)" />
              <span className="flex-1 truncate text-left">
                {outputDir || t('common.selectDirSameSource')}
              </span>
            </button>
          </div>

          {outputs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {t('modules.mpkg-extractor.extractedCount', { count: outputs.length })}
              </span>
              <ul className="flex flex-col gap-1">
                {outputs.map((p) => (
                  <li
                    key={p}
                    className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1 text-[11px]"
                    style={{
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text-muted)',
                    }}
                  >
                    <Film size={12} color="var(--color-accent)" className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate" title={p}>
                      {basename(p)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openPreview(p, basename(p))}
                      title={t('preview.preview')}
                      aria-label={t('preview.preview')}
                      className="flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 transition-colors duration-150 hover:bg-[var(--color-surface-3)]"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      <Play size={11} />
                      {t('preview.preview')}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  const dir = dirOf(outputs[0] ?? '');
                  if (dir) void openPath(dir);
                }}
                className="mt-1 flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-2)]"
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
      }
      pickerSlot={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={pickFiles}
            disabled={isRunning}
            className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
            }}
          >
            <FilePlus2 size={14} />
            {t('common.selectMpkg')}
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={files.length === 0 || isRunning}
            className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
            }}
          >
            <Eraser size={14} />
            {t('common.clear')}
          </button>
        </div>
      }
    />
  );
}
