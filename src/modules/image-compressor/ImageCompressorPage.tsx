import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '../../lib/dialog';
import {
  readLastInputDir,
  rememberInputPath,
  resolveOutputDir,
  useOutputDir,
} from '../_shared/outputDir';
import { AnimatePresence, motion } from 'framer-motion';
import { Eraser, FilePlus2, FolderOpen, Play } from 'lucide-react';
import { Button, SegmentedControl, Slider, toast } from '../../components/ui';
import { spring, staggerContainer, staggerItem } from '../../lib/motion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';
import type { FileItem, FileStatus, ProgressInfo } from '../_shared/types';

// src/modules/image-compressor/ImageCompressorPage.tsx
// Task 5.2 — Batch image compressor. Drag a set of images, pick quality +
// output format, run `compress_batch`, then show before/after size +
// compression ratio per file.

type CompressFormat = 'JPG' | 'PNG' | 'WebP';

interface CompressOpts {
  format: string;
  quality: number;
}

interface CompressResultEntry {
  input: string;
  output: string;
  input_size: number;
  output_size: number;
}

interface BatchProgress {
  current?: number;
  total?: number;
  message?: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const uid = (): string => Math.random().toString(36).slice(2, 9);

const makeItemFromPath = (path: string): FileItem => ({
  id: `${path}-${uid()}`,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
});

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

const INITIAL_PROGRESS: ProgressInfo = { current: 0, total: 0, status: 'idle' };

export default function ImageCompressorPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [format, setFormat] = useState<CompressFormat>('JPG');
  const [quality, setQuality] = useState(80);
  const [outputDir, setOutputDir] = useOutputDir('image-compressor');
  const [results, setResults] = useState<CompressResultEntry[]>([]);
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL_PROGRESS);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let un: UnlistenFn | null = null;
    listen<BatchProgress>('convert://progress', (e) => {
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

  const appendItems = useCallback((incoming: FileItem[]) => {
    if (incoming.length === 0) return;
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.path));
      const fresh = incoming.filter((f) => !existing.has(f.path));
      return fresh.length > 0 ? [...prev, ...fresh] : prev;
    });
  }, []);

  const addPaths = useCallback(
    (paths: string[]) => {
      appendItems(
        paths.filter((p) => IMAGE_EXT_RE.test(p)).map(makeItemFromPath),
      );
    },
    [appendItems],
  );

  useTauriFileDrop({ onPaths: addPaths });

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleClear = useCallback(() => {
    setFiles([]);
    setResults([]);
    setProgress(INITIAL_PROGRESS);
  }, []);

  const pickFiles = useCallback(async () => {
    try {
      const result = await open({
        multiple: true,
        defaultPath: readLastInputDir('image-compressor') || undefined,
        filters: [{ name: t('modules.image-compressor.image'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      if (paths.length > 0) rememberInputPath('image-compressor', paths[0]);
      addPaths(paths);
    } catch {
      // ignore
    }
  }, [addPaths, t]);

  const pickFolder = useCallback(async () => {
    try {
      const dir = await open({
        directory: true,
        multiple: false,
        defaultPath: readLastInputDir('image-compressor') || undefined,
      });
      if (typeof dir !== 'string' || dir.length === 0) return;
      try {
        const scanned = await invoke<
          { path: string; name: string; size: number }[]
        >('scan_image_files', { paths: [dir] });
        appendItems(
          scanned.map((s) => ({
            id: `${s.path}-${uid()}`,
            name: s.name || basename(s.path),
            path: s.path,
            size: s.size,
            status: 'pending' as FileStatus,
          })),
        );
        if (scanned.length === 0) {
          toast.info(t('modules.image-converter.folderNoImages'));
        }
      } catch {
        // Browser dev / non-Tauri fallback — nothing to scan.
      }
    } catch {
      // ignore
    }
  }, [appendItems, t]);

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
    // Empty picker = same directory as the first queued image.
    const targetDir = resolveOutputDir(outputDir, files);
    if (!targetDir) {
      toast.error(t('modules.image-compressor.outputRequired'));
      return;
    }
    setIsRunning(true);
    setResults([]);
    setProgress({
      current: 0,
      total: files.length,
      fileName: files[0]?.name,
      message: t('modules.image-compressor.preparing'),
      status: 'running',
    });

    const validFiles: FileItem[] = [];
    for (const f of files) {
      if (!f.path) {
        setFileStatus(f.id, 'error', t('modules.image-compressor.missingPath'));
      } else {
        validFiles.push(f);
        setFileStatus(f.id, 'processing');
      }
    }

    if (validFiles.length === 0) {
      setProgress((p) => ({ ...p, status: 'error', message: t('modules.image-compressor.noValidFiles') }));
      setIsRunning(false);
      return;
    }

    const inputs = validFiles.map((f) => f.path);
    const opts: CompressOpts = { format: format.toLowerCase(), quality };

    try {
      const res = await invoke<CompressResultEntry[]>('compress_batch', {
        inputs,
        outputDir: targetDir,
        opts,
      });
      setResults(res);
      const outputByInput = new Map(res.map((r) => [r.input, r]));
      let succeeded = 0;
      for (const f of validFiles) {
        const hit = outputByInput.get(f.path);
        if (hit) {
          succeeded += 1;
          setFileStatus(f.id, 'done', undefined, hit.output);
        } else {
          setFileStatus(f.id, 'error', t('modules.image-compressor.compressFailed'));
        }
      }
      setProgress((p) => ({
        ...p,
        current: files.length,
        total: files.length,
        message:
          succeeded === validFiles.length
            ? t('modules.image-compressor.doneAll', { count: succeeded })
            : t('modules.image-compressor.donePartial', { ok: succeeded, total: validFiles.length }),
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
  }, [files, isRunning, outputDir, format, quality, setFileStatus, t]);

  return (
    <motion.div
      className="mx-auto flex h-full w-full max-w-5xl flex-col gap-4 p-6"
      initial="initial"
      animate="animate"
      variants={staggerContainer}
    >
      <header className="flex flex-col gap-1">
        <h1
          className="text-[20px] font-semibold tracking-tight"
          style={{ color: 'var(--color-text)' }}
        >
          {t('modules.image-compressor.title')}
        </h1>
        <p
          className="text-[13px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.image-compressor.pageDesc')}
        </p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        {/* Drop zone + result list */}
        <motion.div
          variants={staggerItem}
          className="flex min-w-0 flex-1 flex-col gap-3"
        >
          <motion.div
            className="relative flex flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed px-6 py-8"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {files.length === 0 ? (
              <div
                className="flex flex-col items-center gap-2 py-10"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                <FilePlus2 size={36} color="var(--color-accent)" />
                <span className="text-[13px]">
                  {t('modules.image-compressor.dropHint')}
                </span>
              </div>
            ) : (
              <ul className="flex w-full flex-col gap-2">
                <AnimatePresence initial={false}>
                  {files.map((f) => {
                    const result = results.find((r) => r.input === f.path);
                    const ratio =
                      result && result.input_size > 0
                        ? Math.max(
                            0,
                            Math.round(
                              (1 - result.output_size / result.input_size) * 100,
                            ),
                          )
                        : null;
                    return (
                      <motion.li
                        key={f.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={spring}
                        className="flex items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2"
                        style={{
                          borderColor: 'var(--color-border)',
                          backgroundColor: 'var(--color-surface-2)',
                        }}
                      >
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span
                            className="truncate text-[13px] font-medium"
                            style={{ color: 'var(--color-text)' }}
                          >
                            {f.name}
                          </span>
                          <span
                            className="text-[11px]"
                            style={{ color: 'var(--color-text-subtle)' }}
                          >
                            {result
                              ? `${formatSize(result.input_size)} → ${formatSize(result.output_size)}`
                              : formatSize(f.size)}
                            {f.error ? ` · ${f.error}` : ''}
                          </span>
                        </div>
                        {ratio !== null && (
                          <span
                            className="shrink-0 rounded-[var(--radius-full)] px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: 'var(--color-accent-soft)',
                              color: 'var(--color-accent)',
                            }}
                          >
                            -{ratio}%
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemove(f.id)}
                          disabled={isRunning}
                          className="shrink-0 rounded-[var(--radius-sm)] px-1.5 py-1 text-[11px] transition-colors disabled:opacity-40"
                          style={{ color: 'var(--color-text-subtle)' }}
                          aria-label={t('common.remove')}
                        >
                          <Eraser size={14} />
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </motion.div>

          <div className="flex justify-end gap-2">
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
              <FilePlus2 size={13} />
              {t('modules.image-compressor.selectFiles')}
            </button>
            <button
              type="button"
              onClick={pickFolder}
              disabled={isRunning}
              title={t('common.selectFolder')}
              className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              <FolderOpen size={13} />
              {t('common.selectFolder')}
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
              <Eraser size={13} />
              {t('common.clear')}
            </button>
          </div>
        </motion.div>

        {/* Settings column */}
        <motion.aside
          variants={staggerItem}
          className="w-full shrink-0 rounded-[var(--radius-lg)] border p-4 lg:w-[280px]"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div className="flex flex-col gap-4">
            <h2
              className="text-[13px] font-semibold uppercase tracking-wide"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {t('modules.image-compressor.outputSettings')}
            </h2>

            <div className="flex flex-col gap-1.5">
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {t('modules.image-compressor.format')}
              </span>
              <SegmentedControl
                fullWidth
                group="compress-format"
                options={[
                  { value: 'JPG', label: 'JPG' },
                  { value: 'PNG', label: 'PNG' },
                  { value: 'WebP', label: 'WebP' },
                ]}
                value={format}
                onChange={(v) => setFormat(v as CompressFormat)}
              />
            </div>

            <Slider
              label={t('modules.image-compressor.quality')}
              value={quality}
              min={1}
              max={100}
              step={1}
              onChange={setQuality}
              format={(v) => `${v}%`}
              disabled={format === 'PNG'}
            />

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
                className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px]"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
              >
                <FolderOpen size={14} color="var(--color-accent)" />
                <span className="flex-1 truncate text-left">
                  {outputDir || t('common.selectDirSameSource')}
                </span>
              </button>
            </div>

            <Button
              variant="primary"
              size="md"
              loading={isRunning}
              disabled={files.length === 0 || isRunning}
              onClick={handleStart}
              icon={<Play size={14} />}
            >
              {t('modules.image-compressor.start')}
            </Button>

            {progress.message && (
              <p
                className="text-[11px]"
                style={{
                  color:
                    progress.status === 'error'
                      ? 'var(--color-error)'
                      : 'var(--color-text-subtle)',
                }}
              >
                {progress.message}
              </p>
            )}
          </div>
        </motion.aside>
      </div>
    </motion.div>
  );
}
