import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '../../lib/dialog';
import { useSettings } from '../../settings/useSettings';
import { useTauriFileDrop } from '../_shared/useTauriFileDrop';
import {
  readLastInputDir,
  readLastOutputDir,
  rememberInputFolder,
  rememberInputPath,
  rememberOutputDir,
} from '../_shared/outputDir';
import { withFileSizes } from '../_shared/fileSizes';
import { fileAssetUrl } from '../../lib/assetUrl';
import { isTauriRuntime } from '../../lib/dialog';
import { toast } from '../../components/ui';
import { Eraser, FilePlus2, FolderInput } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import type { FileItem, FileStatus, ProgressInfo } from '../_shared/types';
import SettingsPanel from './SettingsPanel';
import CropDialog from './CropDialog';
import {
  DEFAULT_IMAGE_OPTIONS,
  toImageOptions,
  type CropBox,
  type ImageOptions,
} from './types';

// src/modules/image-converter/ImageConverterPage.tsx
// Wires the image converter together: file queue, settings panel, optional
// crop dialog, and a batch `convert_image` Tauri command with progress.

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp|gif|ico|tiff?|avif)$/i;

/** Matches `converters::image::ConvertResult` from the Rust backend. */
interface ConvertResultEntry {
  input: string;
  output: string;
  input_size: number;
  output_size: number;
}

interface ConvertProgress {
  current?: number;
  total?: number;
  message?: string;
}

/** Matches `converters::scan::ScannedFile` from the Rust backend. */
interface ScannedImage {
  path: string;
  name: string;
  size: number;
}

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const basename = (p: string): string => p.split(/[\\/]/).pop() ?? p;

const dirOf = (p: string): string => p.replace(/[/\\][^/\\]+$/, '');

const uid = (): string => Math.random().toString(36).slice(2, 9);

const makeItemFromFile = (file: File): FileItem => {
  const path = (file as unknown as { path?: string }).path ?? '';
  const isImage = IMAGE_EXT_RE.test(file.name);
  return {
    id: `${file.name}-${file.size}-${uid()}`,
    name: file.name,
    path,
    size: file.size,
    status: 'pending',
    thumbnail: isImage ? URL.createObjectURL(file) : undefined,
  };
};

const makeItemFromPath = (path: string): FileItem => ({
  id: `${path}-${uid()}`,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
  thumbnail: IMAGE_EXT_RE.test(path) ? (fileAssetUrl(path) ?? undefined) : undefined,
});

const makeItemFromScan = (s: ScannedImage): FileItem => ({
  id: `${s.path}-${uid()}`,
  name: s.name,
  path: s.path,
  size: s.size,
  status: 'pending',
  thumbnail: fileAssetUrl(s.path) ?? undefined,
});

const INITIAL_PROGRESS: ProgressInfo = { current: 0, total: 0, status: 'idle' };

export default function ImageConverterPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [options, setOptions] = useState<ImageOptions>(() => ({
    ...DEFAULT_IMAGE_OPTIONS,
    outputDir:
      readLastOutputDir('image-converter') ||
      useSettings.getState().defaultOutputDir,
  }));
  // Remember an explicitly picked output directory for next time.
  const handleOptionsChange = useCallback((next: ImageOptions) => {
    if (next.outputDir) rememberOutputDir('image-converter', next.outputDir);
    setOptions(next);
  }, []);
  // Per-file crop rectangles [x, y, w, h] in source pixels; applied only to
  // the files that have an explicit selection via single-input invocations.
  const [cropBoxes, setCropBoxes] = useState<Record<string, CropBox>>({});
  const [cropTarget, setCropTarget] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL_PROGRESS);
  const [isRunning, setIsRunning] = useState(false);

  // Listen for convert progress events (per-file current/total/message).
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
        // Outside Tauri (browser dev) — silent.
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

  // Append items while skipping paths that are already queued (adding the
  // same folder twice should not duplicate hundreds of rows).
  const appendItems = useCallback((items: FileItem[]) => {
    if (items.length === 0) return;
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.path).filter(Boolean));
      const fresh = items.filter((f) => !f.path || !existing.has(f.path));
      return fresh.length > 0 ? [...prev, ...fresh] : prev;
    });
  }, []);

  /**
   * Add files or whole folders (dropped or picked). Folders are expanded
   * recursively by the Rust `scan_image_files` command so picking a folder
   * with nested albums works in one go.
   */
  const addPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      let items: FileItem[] = [];
      if (isTauriRuntime()) {
        try {
          const scanned = await invoke<ScannedImage[]>('scan_image_files', {
            paths,
          });
          items = scanned.map(makeItemFromScan);
        } catch {
          items = [];
        }
      }
      if (items.length === 0) {
        // Browser preview / fallback: filter by extension locally.
        items = paths.filter((p) => IMAGE_EXT_RE.test(p)).map(makeItemFromPath);
      }
      if (items.length === 0) {
        toast.info(t('modules.image-converter.folderNoImages'));
        return;
      }
      const first = items[0];
      if (first.path) rememberInputPath('image-converter', first.path);
      appendItems(items);
    },
    [appendItems, t],
  );

  useTauriFileDrop({ onPaths: addPaths });

  const handleFiles = useCallback((incoming: File[]) => {
    const items = incoming.map(makeItemFromFile);
    if (items.length > 0) setFiles((prev) => [...prev, ...items]);
  }, []);

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    setCropBoxes((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const handleRemoveMany = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setFiles((prev) => prev.filter((f) => !idSet.has(f.id)));
    setCropBoxes((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of ids) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const handleReorder = useCallback((from: number, to: number) => {
    setFiles((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const handleClear = useCallback(() => {
    setFiles([]);
    setCropBoxes({});
    setProgress(INITIAL_PROGRESS);
  }, []);

  const handleProgressReset = useCallback(() => {
    setProgress(INITIAL_PROGRESS);
  }, []);

  const pickFiles = useCallback(async () => {
    try {
      const result = await open({
        multiple: true,
        defaultPath: readLastInputDir('image-converter') || undefined,
        filters: [
          {
            name: t('fileFilters.image'),
            extensions: [
              'png',
              'jpg',
              'jpeg',
              'webp',
              'bmp',
              'gif',
              'ico',
              'tiff',
              'tif',
              'avif',
            ],
          },
        ],
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      if (paths.length > 0) rememberInputPath('image-converter', paths[0]);
      const items = await withFileSizes(paths.map(makeItemFromPath));
      appendItems(items);
    } catch {
      // dialog plugin unavailable in browser dev — ignore.
    }
  }, [appendItems, t]);

  const pickFolder = useCallback(async () => {
    try {
      const dir = await open({
        directory: true,
        multiple: false,
        defaultPath: readLastInputDir('image-converter') || undefined,
      });
      if (typeof dir !== 'string' || !dir) return;
      await addPaths([dir]);
      // Remember the folder itself (not the folder of the first nested image).
      rememberInputFolder('image-converter', dir);
    } catch {
      // ignore
    }
  }, [addPaths]);

  const openCrop = useCallback(() => {
    const first = files[0];
    if (!first || !first.path) return;
    setCropTarget(first.id);
  }, [files]);

  const handleStart = useCallback(async () => {
    if (files.length === 0 || isRunning) return;
    setIsRunning(true);
    setProgress({
      current: 0,
      total: files.length,
      fileName: files[0]?.name,
      message: t('common.preparing'),
      status: 'running',
    });

    // Mark files without a path as errored up-front; collect the rest.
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

    const outDir = options.outputDir || dirOf(validFiles[0].path);
    const opts = toImageOptions(options);

    const isValidBox = (b?: CropBox): b is CropBox =>
      Array.isArray(b) && b.length === 4 && b[2] > 0 && b[3] > 0;

    const plainFiles = validFiles.filter((f) => !isValidBox(cropBoxes[f.id]));
    const croppedFiles = validFiles.filter((f) => isValidBox(cropBoxes[f.id]));

    const allResults: ConvertResultEntry[] = [];
    let lastError = '';

    try {
      if (plainFiles.length > 0) {
        const results = await invoke<ConvertResultEntry[]>('convert_image', {
          inputs: plainFiles.map((f) => f.path),
          outputDir: outDir,
          opts,
        });
        allResults.push(...results);
      }

      // Cropped files run one-by-one with their own crop box so different-sized
      // images in the same batch are never cropped with another image's rect.
      for (const f of croppedFiles) {
        const box = cropBoxes[f.id];
        try {
          const results = await invoke<ConvertResultEntry[]>('convert_image', {
            inputs: [f.path],
            outputDir: outDir,
            opts: {
              ...opts,
              crop: { x: box[0], y: box[1], width: box[2], height: box[3] },
            },
          });
          allResults.push(...results);
        } catch (err) {
          lastError = errMessage(err);
        }
      }

      // Map results back to file items by matching the input path.
      const outputByInput = new Map(allResults.map((r) => [r.input, r.output]));
      let succeeded = 0;
      for (const f of validFiles) {
        const outPath = outputByInput.get(f.path);
        if (outPath) {
          succeeded += 1;
          setFileStatus(f.id, 'done', undefined, outPath);
        } else {
          setFileStatus(f.id, 'error', lastError || t('common.convertFailedSkipped'));
        }
      }

      setProgress((p) => ({
        ...p,
        current: files.length,
        total: files.length,
        message:
          succeeded === validFiles.length
            ? t('common.doneRatio', { succeeded, total: validFiles.length })
            : t('common.partialRatio', { succeeded, total: validFiles.length }),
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
  }, [files, isRunning, options, cropBoxes, setFileStatus, t]);

  const cropTargetFile = cropTarget
    ? files.find((f) => f.id === cropTarget) ?? null
    : null;

  return (
    <>
      <ConverterLayout
        title={t('modules.image-converter.title')}
        description={t('modules.image-converter.pageDesc')}
        accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.ico,.tif,.tiff,.avif"
        onFiles={handleFiles}
        files={files}
        onRemove={handleRemove}
        onReorder={handleReorder}
        onRemoveMany={handleRemoveMany}
        onClearAll={handleClear}
        onStart={handleStart}
        onStartDisabled={files.length === 0 || isRunning}
        progress={progress}
        onProgressReset={handleProgressReset}
        settingsPanel={
          <SettingsPanel
            value={options}
            onChange={handleOptionsChange}
            fileCount={files.length}
            cropCount={Object.keys(cropBoxes).length}
            onOpenCrop={openCrop}
          />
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
              {t('common.selectFiles')}
            </button>
            <button
              type="button"
              onClick={pickFolder}
              disabled={isRunning}
              className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              <FolderInput size={14} />
              {t('modules.image-converter.selectFolder')}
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

      {cropTargetFile && (
        <CropDialog
          path={cropTargetFile.path}
          onCancel={() => setCropTarget(null)}
          onConfirm={(box) => {
            setCropBoxes((prev) => ({ ...prev, [cropTargetFile.id]: box }));
            setCropTarget(null);
          }}
        />
      )}
    </>
  );
}
