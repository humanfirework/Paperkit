import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open } from '../../lib/dialog';
import { useSettings } from '../../settings/useSettings';
import { Eraser, FilePlus2, FolderOpen } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import type { FileItem, FileStatus, ProgressInfo } from '../_shared/types';
import { useTauriFileDrop } from '../_shared/useTauriFileDrop';
import {
  readLastInputDir,
  readLastOutputDir,
  rememberInputPath,
  rememberOutputDir,
} from '../_shared/outputDir';
import {
  clampParallelJobs,
  makeUniqueName,
  runPool,
  useFfmpegBatch,
} from '../_shared/ffmpegBatch';

// src/modules/video-converter/VideoConverterPage.tsx
// Video transcoder: presets (mobile / web / wechat / custom) + optional clip.
// Args are assembled on the frontend and run via `invoke_ffmpeg`; progress is
// surfaced through the `ffmpeg://progress` event.

type VideoFormat = 'MP4' | 'WebM' | 'MKV' | 'MOV' | 'AVI';
type Preset = 'mobile' | 'web' | 'wechat' | 'custom';

interface VideoOptions {
  format: VideoFormat;
  preset: Preset;
  width: number;
  height: number;
  keepAspect: boolean;
  bitrate: string;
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

const VIDEO_FORMATS: VideoFormat[] = ['MP4', 'WebM', 'MKV', 'MOV', 'AVI'];

const CODECS: Record<VideoFormat, { v: string; a: string; ext: string }> = {
  MP4: { v: 'libx264', a: 'aac', ext: 'mp4' },
  WebM: { v: 'libvpx-vp9', a: 'libopus', ext: 'webm' },
  MKV: { v: 'libx264', a: 'aac', ext: 'mkv' },
  MOV: { v: 'libx264', a: 'aac', ext: 'mov' },
  AVI: { v: 'mpeg4', a: 'mp3', ext: 'avi' },
};

const PRESET_LABEL_KEY: Record<Preset, string> = {
  mobile: 'modules.video-converter.presetMobile',
  web: 'modules.video-converter.presetWeb',
  wechat: 'modules.video-converter.presetWechat',
  custom: 'modules.video-converter.presetCustom',
};

const PRESETS: Record<
  Preset,
  { width: number; height: number; bitrate: string; fps: number }
> = {
  mobile: { width: 1280, height: 720, bitrate: '2M', fps: 30 },
  web: { width: 1920, height: 1080, bitrate: '4M', fps: 30 },
  wechat: { width: 1280, height: 720, bitrate: '1M', fps: 30 },
  custom: { width: 0, height: 0, bitrate: '2M', fps: 30 },
};

const DEFAULT_OPTIONS: VideoOptions = {
  format: 'MP4',
  preset: 'mobile',
  width: 1280,
  height: 720,
  keepAspect: true,
  bitrate: '2M',
  fps: 30,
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

const buildScaleFilter = (o: VideoOptions): string | null => {
  if (!o.width && !o.height) return null;
  if (o.width && o.height) {
    return o.keepAspect
      ? `scale=${o.width}:${o.height}:force_original_aspect_ratio=decrease`
      : `scale=${o.width}:${o.height}`;
  }
  if (o.width) return `scale=${o.width}:-2`;
  return `scale=-2:${o.height}`;
};

const buildArgs = (input: string, output: string, o: VideoOptions): string[] => {
  const codec = CODECS[o.format];
  const args: string[] = ['-i', input];
  if (o.clipEnabled && o.start && o.end) {
    args.push('-ss', o.start, '-to', o.end);
  }
  const vf = buildScaleFilter(o);
  if (vf) args.push('-vf', vf);
  if (o.bitrate) args.push('-b:v', o.bitrate);
  if (o.fps > 0) args.push('-r', String(o.fps));
  args.push('-c:v', codec.v, '-c:a', codec.a, output);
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

export default function VideoConverterPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [options, setOptions] = useState<VideoOptions>(() => ({
    ...DEFAULT_OPTIONS,
    outputDir:
      readLastOutputDir('video-converter') ||
      useSettings.getState().defaultOutputDir,
  }));
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL_PROGRESS);
  const [isRunning, setIsRunning] = useState(false);
  const batch = useFfmpegBatch(setProgress);

  const set = useCallback(
    <K extends keyof VideoOptions>(k: K, v: VideoOptions[K]) =>
      setOptions((prev) => ({ ...prev, [k]: v })),
    [],
  );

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
    const items = paths
      .filter((p) => VIDEO_EXT_RE.test(p))
      .map(makeItemFromPath);
    if (items.length > 0) setFiles((prev) => [...prev, ...items]);
  }, []);

  useTauriFileDrop({ onPaths: addPaths });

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
        defaultPath: readLastInputDir('video-converter') || undefined,
        filters: [
          {
            name: t('fileFilters.video'),
            extensions: ['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v', 'flv', 'wmv', 'ts'],
          },
        ],
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      if (paths.length > 0) rememberInputPath('video-converter', paths[0]);
      const items = paths.map(makeItemFromPath);
      if (items.length > 0) setFiles((prev) => [...prev, ...items]);
    } catch {
      // ignore
    }
  }, [t]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({
        directory: true,
        multiple: false,
        defaultPath: options.outputDir || undefined,
      });
      if (typeof dir === 'string' && dir.length > 0) {
        set('outputDir', dir);
        rememberOutputDir('video-converter', dir);
      }
    } catch {
      // ignore
    }
  }, [set, options.outputDir]);

  const applyPreset = useCallback((preset: Preset) => {
    const p = PRESETS[preset];
    setOptions((prev) => ({
      ...prev,
      preset,
      width: p.width,
      height: p.height,
      bitrate: p.bitrate,
      fps: p.fps,
    }));
  }, []);

  const handleStart = useCallback(async () => {
    if (files.length === 0 || isRunning) return;
    setIsRunning(true);
    batch.begin(files.length);
    setProgress({
      current: 0,
      total: files.length,
      fileName: files[0]?.name,
      message: t('common.preparing'),
      status: 'running',
    });

    const codec = CODECS[options.format];
    const concurrency = clampParallelJobs(useSettings.getState().parallelJobs);
    const usedNames = new Set<string>();
    const runId = `${Date.now()}`;
    let succeeded = 0;

    await runPool(files, concurrency, async (f) => {
      if (!f.path) {
        setFileStatus(f.id, 'error', t('common.missingPath'));
        return;
      }

      const jobId = `${runId}-${f.id}`;
      batch.add(jobId, f.name);
      setFileStatus(f.id, 'processing');

      const base = f.name.replace(/\.[^.]+$/, '');
      const outDir = options.outputDir || dirOf(f.path);
      const outputPath = joinPath(outDir, makeUniqueName(base, codec.ext, usedNames));
      const args = buildArgs(f.path, outputPath, options);

      try {
        const result = await invoke<FFmpegResult>('invoke_ffmpeg', { args, jobId });
        if (result?.ok) {
          succeeded += 1;
          setFileStatus(f.id, 'done', undefined, outputPath);
        } else {
          setFileStatus(f.id, 'error', extractError(result, t));
        }
      } catch (err) {
        setFileStatus(f.id, 'error', errMessage(err));
      } finally {
        batch.complete(jobId);
      }
    });
    batch.end();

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
  }, [files, isRunning, options, setFileStatus, batch, t]);

  return (
    <ConverterLayout
      title={t('modules.video-converter.title')}
      description={t('modules.video-converter.pageDesc')}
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
            {t('modules.video-converter.transcodeSettings')}
          </h2>

          {/* Format */}
          <div className="flex flex-col gap-1.5">
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('common.outputFormat')}
            </span>
            <select
              className={inputCls}
              style={inputStyle}
              value={options.format}
              onChange={(e) => set('format', e.target.value as VideoFormat)}
            >
              {VIDEO_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          {/* Preset */}
          <div className="flex flex-col gap-1.5">
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('modules.video-converter.preset')}
            </span>
            <select
              className={inputCls}
              style={inputStyle}
              value={options.preset}
              onChange={(e) => applyPreset(e.target.value as Preset)}
            >
              {(Object.keys(PRESETS) as Preset[]).map((p) => (
                <option key={p} value={p}>
                  {t(PRESET_LABEL_KEY[p])}
                </option>
              ))}
            </select>
          </div>

          {/* Resolution */}
          <div className="flex flex-col gap-2 rounded-[var(--radius-sm)] border p-2.5" style={{ borderColor: 'var(--color-border)' }}>
            <span className={labelCls} style={{ color: 'var(--color-text)' }}>
              {t('modules.video-converter.resolution')}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                placeholder={t('modules.video-converter.widthPlaceholder')}
                value={options.width || ''}
                onChange={(e) => set('width', Math.max(0, Number(e.target.value)))}
                className={inputCls}
                style={inputStyle}
              />
              <span style={{ color: 'var(--color-text-subtle)' }}>×</span>
              <input
                type="number"
                min={0}
                placeholder={t('modules.video-converter.heightPlaceholder')}
                value={options.height || ''}
                onChange={(e) => set('height', Math.max(0, Number(e.target.value)))}
                className={inputCls}
                style={inputStyle}
              />
            </div>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={options.keepAspect}
                onChange={(e) => set('keepAspect', e.target.checked)}
                style={{ accentColor: 'var(--color-accent)' }}
              />
              <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                {t('common.keepAspect')}
              </span>
            </label>
          </div>

          {/* Bitrate + FPS */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1.5">
              <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                {t('modules.video-converter.videoBitrate')}
              </span>
              <input
                type="text"
                value={options.bitrate}
                onChange={(e) => set('bitrate', e.target.value)}
                placeholder={t('modules.video-converter.bitratePlaceholder')}
                className={inputCls}
                style={inputStyle}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                {t('modules.video-converter.fps')}
              </span>
              <input
                type="number"
                min={1}
                max={120}
                value={options.fps}
                onChange={(e) => set('fps', Math.max(1, Number(e.target.value)))}
                className={inputCls}
                style={inputStyle}
              />
            </div>
          </div>

          {/* Clip */}
          <div className="flex flex-col gap-2 rounded-[var(--radius-sm)] border p-2.5" style={{ borderColor: 'var(--color-border)' }}>
            <label className="flex items-center justify-between">
              <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                {t('modules.video-converter.clip')}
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

          {/* Output dir */}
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
