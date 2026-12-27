import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open } from '../../lib/dialog';
import { useSettings } from '../../settings/useSettings';
import { Eraser, FilePlus2, FolderOpen } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import type { FileItem, FileStatus, ProgressInfo } from '../_shared/types';

// src/modules/video-to-gif/VideoToGifPage.tsx
// Video → animated GIF (two-pass palettegen + paletteuse) or animated WebP
// (single libwebp pass with -loop 0 -lossless 0). Args are frontend-assembled
// and run via `invoke_ffmpeg`.

type GifFormat = 'GIF' | 'WebP';

interface GifOptions {
  format: GifFormat;
  /** 0 = keep original width. */
  width: number;
  fps: number;
  clipEnabled: boolean;
  start: string;
  end: string;
  outputDir: string;
}

interface FFmpegResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  duration_ms: number;
}

interface FFmpegProgress {
  current: number;
  total: number;
  message?: string;
}

const GIF_FORMATS: GifFormat[] = ['GIF', 'WebP'];

const EXT: Record<GifFormat, string> = {
  GIF: 'gif',
  WebP: 'webp',
};

const DEFAULT_OPTIONS: GifOptions = {
  format: 'GIF',
  width: 480,
  fps: 15,
  clipEnabled: false,
  start: '00:00:00',
  end: '00:00:00',
  outputDir: '',
};

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const basename = (p: string): string => p.split(/[\\/]/).pop() ?? p;

const dirOf = (p: string): string => p.replace(/[/\\][^/\\]+$/, '');

const joinPath = (dir: string, name: string): string => {
  if (!dir) return name;
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.endsWith(sep) ? `${dir}${name}` : `${dir}${sep}${name}`;
};

const uid = (): string => Math.random().toString(36).slice(2, 9);

const VIDEO_EXT_RE = /\.(mp4|webm|mkv|mov|avi|m4v|flv|wmv|ts)$/i;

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

/** Width token for the scale filter: 0 → -1 (keep original). */
const widthToken = (w: number): number => (w > 0 ? w : -1);

const clipPrefix = (o: GifOptions): string[] =>
  o.clipEnabled && o.start && o.end ? ['-ss', o.start, '-to', o.end] : [];

// Pass 1: generate the palette from the (clipped) video.
const buildPaletteArgs = (
  input: string,
  palettePath: string,
  o: GifOptions,
): string[] => {
  const w = widthToken(o.width);
  const args = [...clipPrefix(o), '-i', input];
  args.push(
    '-vf',
    `fps=${o.fps},scale=${w}:-1:flags=lanczos,palettegen`,
    palettePath,
  );
  return args;
};

// Pass 2: apply the palette to produce the GIF.
const buildGifArgs = (
  input: string,
  palettePath: string,
  output: string,
  o: GifOptions,
): string[] => {
  const w = widthToken(o.width);
  const filter = `fps=${o.fps},scale=${w}:-1:flags=lanczos[v];[v][1:v]paletteuse`;
  const args = [...clipPrefix(o), '-i', input, '-i', palettePath];
  args.push('-filter_complex', filter, output);
  return args;
};

// WebP: single libwebp pass with -loop 0 -lossless 0.
const buildWebpArgs = (
  input: string,
  output: string,
  o: GifOptions,
): string[] => {
  const w = widthToken(o.width);
  const args = [...clipPrefix(o), '-i', input];
  args.push('-vf', `fps=${o.fps},scale=${w}:-1:flags=lanczos`);
  args.push('-c:v', 'libwebp', '-loop', '0', '-lossless', '0', output);
  return args;
};

const extractError = (r: FFmpegResult, t: (key: string, opts?: Record<string, unknown>) => string): string => {
  const lines = r.stderr
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  return lines[lines.length - 1] ?? t('common.ffmpegExitCode', { code: r.code ?? '?' });
};

const INITIAL_PROGRESS: ProgressInfo = { current: 0, total: 0, status: 'idle' };

const labelCls = 'text-[12px] font-medium';
const inputCls =
  'w-full rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] outline-none focus:border-[var(--color-accent)]';
const inputStyle = {
  borderColor: 'var(--color-border)',
  backgroundColor: 'var(--color-surface-2)',
  color: 'var(--color-text)',
} as const;

export default function VideoToGifPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [options, setOptions] = useState<GifOptions>(() => ({
    ...DEFAULT_OPTIONS,
    outputDir: useSettings.getState().defaultOutputDir,
  }));
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL_PROGRESS);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let un: UnlistenFn | null = null;
    listen<FFmpegProgress>('ffmpeg://progress', (e) => {
      if (cancelled) return;
      setProgress((p) => ({
        ...p,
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

  const set = useCallback(
    <K extends keyof GifOptions>(k: K, v: GifOptions[K]) =>
      setOptions((prev) => ({ ...prev, [k]: v })),
    [],
  );

  const setFileStatus = useCallback(
    (id: string, status: FileStatus, error?: string) => {
      setFiles((prev) =>
        prev.map((f) => (f.id === id ? { ...f, status, error } : f)),
      );
    },
    [],
  );

  const handleFiles = useCallback((incoming: File[]) => {
    const items = incoming
      .filter((f) => VIDEO_EXT_RE.test(f.name))
      .map(makeItemFromFile);
    if (items.length > 0) setFiles((prev) => [...prev, ...items]);
  }, []);

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleClear = useCallback(() => {
    setFiles([]);
    setProgress(INITIAL_PROGRESS);
  }, []);

  const pickFiles = useCallback(async () => {
    try {
      const result = await open({
        multiple: true,
        filters: [
          {
            name: t('fileFilters.video'),
            extensions: ['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v', 'flv', 'wmv', 'ts'],
          },
        ],
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      const items = paths.map(makeItemFromPath);
      if (items.length > 0) setFiles((prev) => [...prev, ...items]);
    } catch {
      // ignore
    }
  }, [t]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({ directory: true, multiple: false });
      if (typeof dir === 'string' && dir.length > 0) set('outputDir', dir);
    } catch {
      // ignore
    }
  }, [set]);

  const runFfmpeg = useCallback(
    async (args: string[]): Promise<FFmpegResult> =>
      invoke<FFmpegResult>('invoke_ffmpeg', { args }),
    [],
  );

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

    const ext = EXT[options.format];
    let succeeded = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setProgress((p) => ({
        ...p,
        current: i,
        total: files.length,
        fileName: f.name,
        message: options.format === 'GIF' ? t('common.generatingPalette') : t('common.converting'),
        status: 'running',
      }));
      setFileStatus(f.id, 'processing');

      if (!f.path) {
        setFileStatus(f.id, 'error', t('common.missingPath'));
        continue;
      }

      const base = f.name.replace(/\.[^.]+$/, '');
      const outDir = options.outputDir || dirOf(f.path);
      const outputPath = joinPath(outDir, `${base}.${ext}`);

      try {
        if (options.format === 'GIF') {
          // Two-pass: palette then gif.
          const palettePath = `${outputPath}.palette.png`;
          const paletteRes = await runFfmpeg(
            buildPaletteArgs(f.path, palettePath, options),
          );
          if (!paletteRes?.ok) {
            setFileStatus(f.id, 'error', extractError(paletteRes, t));
            continue;
          }
          setProgress((p) => ({ ...p, message: t('common.composingGif') }));
          const gifRes = await runFfmpeg(
            buildGifArgs(f.path, palettePath, outputPath, options),
          );
          if (gifRes?.ok) {
            succeeded += 1;
            setFileStatus(f.id, 'done');
          } else {
            setFileStatus(f.id, 'error', extractError(gifRes, t));
          }
        } else {
          const webpRes = await runFfmpeg(
            buildWebpArgs(f.path, outputPath, options),
          );
          if (webpRes?.ok) {
            succeeded += 1;
            setFileStatus(f.id, 'done');
          } else {
            setFileStatus(f.id, 'error', extractError(webpRes, t));
          }
        }
      } catch (err) {
        setFileStatus(f.id, 'error', errMessage(err));
      }
    }

    setProgress((p) => ({
      ...p,
      current: files.length,
      total: files.length,
      message:
        succeeded === files.length
          ? t('common.doneRatio', { succeeded, total: files.length })
          : t('common.partialRatio', { succeeded, total: files.length }),
      status: succeeded === files.length ? 'done' : 'error',
    }));
    setIsRunning(false);
  }, [files, isRunning, options, setFileStatus, runFfmpeg, t]);

  return (
    <ConverterLayout
      title={t('modules.video-to-gif.title')}
      description={t('modules.video-to-gif.pageDesc')}
      accept=".mp4,.webm,.mkv,.mov,.avi,.m4v,.flv,.wmv,.ts"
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
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('common.outputFormat')}
            </span>
            <select
              className={inputCls}
              style={inputStyle}
              value={options.format}
              onChange={(e) => set('format', e.target.value as GifFormat)}
            >
              {GIF_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f === 'GIF' ? t('modules.video-to-gif.gifAnimated') : t('modules.video-to-gif.webpAnimated')}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('modules.video-to-gif.widthHint')}
            </span>
            <input
              type="number"
              min={0}
              value={options.width || ''}
              onChange={(e) => set('width', Math.max(0, Number(e.target.value)))}
              className={inputCls}
              style={inputStyle}
              placeholder={t('modules.video-to-gif.widthPlaceholder')}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('modules.video-to-gif.fps')}
            </span>
            <input
              type="number"
              min={1}
              max={60}
              value={options.fps}
              onChange={(e) => set('fps', Math.max(1, Number(e.target.value)))}
              className={inputCls}
              style={inputStyle}
            />
          </div>

          <div
            className="flex flex-col gap-2 rounded-[var(--radius-sm)] border p-2.5"
            style={{ borderColor: 'var(--color-border)' }}
          >
            <label className="flex items-center justify-between">
              <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                {t('modules.video-to-gif.clip')}
              </span>
              <input
                type="checkbox"
                checked={options.clipEnabled}
                onChange={(e) => set('clipEnabled', e.target.checked)}
                style={{ accentColor: 'var(--color-accent)' }}
              />
            </label>
            {options.clipEnabled && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={options.start}
                  onChange={(e) => set('start', e.target.value)}
                  placeholder="00:00:00"
                  className={inputCls}
                  style={inputStyle}
                />
                <span style={{ color: 'var(--color-text-subtle)' }}>→</span>
                <input
                  type="text"
                  value={options.end}
                  onChange={(e) => set('end', e.target.value)}
                  placeholder="00:00:00"
                  className={inputCls}
                  style={inputStyle}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('common.outputDir')}
            </span>
            <button
              type="button"
              onClick={pickOutputDir}
              className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px]"
              style={inputStyle}
            >
              <FolderOpen size={14} color="var(--color-text-muted)" />
              <span className="flex-1 truncate text-left">
                {options.outputDir || t('common.selectDirSameSource')}
              </span>
            </button>
          </div>
        </div>
      }
      pickerSlot={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={pickFiles}
            disabled={isRunning}
            className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
            style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
          >
            <FilePlus2 size={14} />
            {t('common.selectVideo')}
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={files.length === 0 || isRunning}
            className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
            style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
          >
            <Eraser size={14} />
            {t('common.clear')}
          </button>
        </div>
      }
    />
  );
}
