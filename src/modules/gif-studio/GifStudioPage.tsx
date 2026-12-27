import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { open, save } from '../../lib/dialog';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Eraser,
  FileDown,
  FilePlus2,
  FolderOpen,
  Play,
} from 'lucide-react';
import { Button, ErrorCard, SegmentedControl, toast } from '../../components/ui';
import { useFileDrop } from '../_shared/useFileDrop';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';
import { useOutputDir } from '../_shared/outputDir';
import { spring } from '../../lib/motion';

// src/modules/gif-studio/GifStudioPage.tsx
// Task 4.2 — GIF studio host page. A SegmentedControl switches between 8
// sub-functions (extract / compose / optimize / reverse / speed / crop /
// watermark / to-video). Each sub-function has its own settings panel and
// invokes the corresponding Tauri command from `lib.rs` (gif_extract_frames,
// gif_compose, …, gif_to_video). Results are previewed inline via
// `convertFileSrc` so the user sees the produced GIF/video immediately.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Mode =
  | 'extract'
  | 'compose'
  | 'optimize'
  | 'reverse'
  | 'speed'
  | 'crop'
  | 'watermark'
  | 'toVideo';

/** Mirrors `converters::gif::GifResult` (serde snake_case). */
interface GifResult {
  output: string;
  frame_count: number;
  width: number;
  height: number;
  duration_ms: number;
}

type RunStatus = 'idle' | 'running' | 'done' | 'error';

interface RunState {
  status: RunStatus;
  message?: string;
}

interface InputItem {
  path: string;
  name: string;
}

interface ModeOptions {
  interval: number;
  fps: number;
  loopCount: number;
  width: number;
  paletteColors: number;
  dropFrames: number;
  speedFactor: number;
  startFrame: number;
  endFrame: number;
  watermarkText: string;
  position: string;
  opacity: number;
  videoFormat: 'mp4' | 'webm';
}

// ---------------------------------------------------------------------------
// Mode configuration
// ---------------------------------------------------------------------------

const MODE_ORDER: Mode[] = [
  'extract',
  'compose',
  'optimize',
  'reverse',
  'speed',
  'crop',
  'watermark',
  'toVideo',
];

const MODE_LABEL_KEY: Record<Mode, string> = {
  extract: 'modules.gif-studio.extractFrames',
  compose: 'modules.gif-studio.compose',
  optimize: 'modules.gif-studio.optimize',
  reverse: 'modules.gif-studio.reverse',
  speed: 'modules.gif-studio.speed',
  crop: 'modules.gif-studio.crop',
  watermark: 'modules.gif-studio.watermark',
  toVideo: 'modules.gif-studio.toVideo',
};

/** Accept filter for each mode's input picker. */
const MODE_ACCEPT: Record<Mode, string[]> = {
  extract: ['gif'],
  compose: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'],
  optimize: ['gif'],
  reverse: ['gif'],
  speed: ['gif'],
  crop: ['gif'],
  watermark: ['gif'],
  toVideo: ['gif'],
};

/** Whether the mode accepts multiple input files. */
const MODE_MULTIPLE: Record<Mode, boolean> = {
  extract: false,
  compose: true,
  optimize: false,
  reverse: false,
  speed: false,
  crop: false,
  watermark: false,
  toVideo: false,
};

/** Whether the mode's output is a directory (vs a single file). */
const MODE_OUTPUT_DIR: Record<Mode, boolean> = {
  extract: true,
  compose: false,
  optimize: false,
  reverse: false,
  speed: false,
  crop: false,
  watermark: false,
  toVideo: false,
};

/** Output file extension for each mode (used by the save dialog filter). */
const MODE_OUTPUT_EXT: Record<Mode, string[]> = {
  extract: ['png'],
  compose: ['gif'],
  optimize: ['gif'],
  reverse: ['gif'],
  speed: ['gif'],
  crop: ['gif'],
  watermark: ['gif'],
  toVideo: ['mp4', 'webm'],
};

const POSITIONS: { value: string; labelKey: string }[] = [
  { value: 'top-left', labelKey: 'modules.gif-studio.positionTopLeft' },
  { value: 'top-right', labelKey: 'modules.gif-studio.positionTopRight' },
  { value: 'bottom-left', labelKey: 'modules.gif-studio.positionBottomLeft' },
  { value: 'bottom-right', labelKey: 'modules.gif-studio.positionBottomRight' },
  { value: 'center', labelKey: 'modules.gif-studio.positionCenter' },
];

const PALETTE_PRESETS = [64, 128, 256];
const SPEED_PRESETS = [0.25, 0.5, 1, 2, 4];

const DEFAULT_OPTIONS: ModeOptions = {
  interval: 1,
  fps: 10,
  loopCount: 0,
  width: 0,
  paletteColors: 128,
  dropFrames: 1,
  speedFactor: 2,
  startFrame: 0,
  endFrame: 0,
  watermarkText: '',
  position: 'bottom-right',
  opacity: 0.6,
  videoFormat: 'mp4',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const dirOf = (p: string): string => p.replace(/[/\\][^/\\]+$/, '');

const joinPath = (dir: string, name: string): string => {
  if (!dir) return name;
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.endsWith(sep) ? `${dir}${name}` : `${dir}${sep}${name}`;
};

const withoutExt = (name: string): string => {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
};

const extOf = (path: string): string => {
  const idx = path.lastIndexOf('.');
  return idx >= 0 ? path.slice(idx + 1).toLowerCase() : '';
};

const matchesAccept = (path: string, accept: string[]): boolean => {
  const ext = extOf(path);
  return accept.includes(ext);
};

const fileToItem = (file: File, accept: string[]): InputItem | null => {
  const path = (file as File & { path?: string }).path ?? '';
  if (!path || !matchesAccept(path, accept)) return null;
  return { path, name: file.name };
};

const pathToItem = (path: string): InputItem => ({
  path,
  name: basename(path),
});

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const labelCls = 'text-[12px] font-medium';
const inputCls =
  'w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] outline-none focus:border-[var(--color-accent)]';
const inputStyle = {
  borderColor: 'var(--color-border)',
  backgroundColor: 'var(--color-surface-2)',
  color: 'var(--color-text)',
} as const;

export function GifStudioPage() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('extract');
  const [inputs, setInputs] = useState<InputItem[]>([]);
  const [outputDir, setOutputDir] = useOutputDir('gif-studio');
  const [outputFile, setOutputFile] = useState('');
  const [options, setOptions] = useState<ModeOptions>(DEFAULT_OPTIONS);
  const [run, setRun] = useState<RunState>({ status: 'idle' });
  const [resultPath, setResultPath] = useState<string | null>(null);
  const [resultIsVideo, setResultIsVideo] = useState(false);
  const [resultFrames, setResultFrames] = useState<number | null>(null);

  const accept = MODE_ACCEPT[mode];
  const multiple = MODE_MULTIPLE[mode];
  const outputIsDir = MODE_OUTPUT_DIR[mode];

  // Reset inputs/output/result when switching modes — each mode is independent.
  const switchMode = useCallback((next: Mode) => {
    setMode(next);
    setInputs([]);
    setOutputFile('');
    setRun({ status: 'idle' });
    setResultPath(null);
    setResultFrames(null);
  }, []);

  const addPaths = useCallback(
    (paths: string[]) => {
      const valid = paths.filter((p) => matchesAccept(p, accept));
      if (valid.length === 0) return;
      const items = valid.map(pathToItem);
      setInputs((prev) => (multiple ? [...prev, ...items] : [items[0]]));
    },
    [accept, multiple],
  );

  const addFiles = useCallback(
    (dropped: File[]) => {
      const items = dropped
        .map((f) => fileToItem(f, accept))
        .filter((x): x is InputItem => x !== null);
      if (items.length === 0) return;
      setInputs((prev) => (multiple ? [...prev, ...items] : [items[0]]));
    },
    [accept, multiple],
  );

  // Tauri native drag/drop (supersedes HTML5 events when dragDropEnabled).
  useTauriFileDrop({ onPaths: addPaths });

  // HTML5 drag/drop — provides visual `isDragging` feedback in browser dev.
  const { isDragging, bind } = useFileDrop({ onFiles: addFiles });

  const handleRemove = useCallback((path: string) => {
    setInputs((prev) => prev.filter((x) => x.path !== path));
  }, []);

  const handleClear = useCallback(() => {
    setInputs([]);
    setRun({ status: 'idle' });
    setResultPath(null);
    setResultFrames(null);
  }, []);

  const pickFiles = useCallback(async () => {
    try {
      const selected = await open({
        multiple,
        filters: [{ name: t('fileFilters.file'), extensions: accept }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      addPaths(paths);
    } catch {
      // Silent.
    }
  }, [accept, multiple, addPaths, t]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({ directory: true, multiple: false });
      if (typeof dir === 'string' && dir.length > 0) setOutputDir(dir);
    } catch {
      // Silent.
    }
  }, []);

  const pickOutputFile = useCallback(async () => {
    try {
      const exts = MODE_OUTPUT_EXT[mode];
      const defaultExt = options.videoFormat === 'webm' ? 'webm' : exts[0];
      const path = await save({
        filters: [{ name: t('fileFilters.output'), extensions: [defaultExt] }],
      });
      if (typeof path === 'string' && path.length > 0) setOutputFile(path);
    } catch {
      // Silent.
    }
  }, [mode, options.videoFormat, t]);

  // Auto-resolve an output path from the first input when the user has not
  // picked one — saves a round-trip for single-file modes.
  const resolvedOutput = useMemo((): string => {
    const firstDir = inputs.length > 0 ? dirOf(inputs[0].path) : '';
    if (outputIsDir) return outputDir || firstDir;
    if (outputFile) return outputFile;
    if (inputs.length === 0) return '';
    const first = inputs[0];
    const dir = firstDir;
    const base = withoutExt(first.name);
    if (mode === 'toVideo') {
      return joinPath(dir, `${base}.${options.videoFormat}`);
    }
    const ext = MODE_OUTPUT_EXT[mode][0];
    return joinPath(dir, `${base}_gif-studio.${ext}`);
  }, [outputIsDir, outputDir, outputFile, inputs, mode, options.videoFormat]);

  const startDisabled = useMemo(() => {
    if (run.status === 'running') return true;
    if (inputs.length === 0) return true;
    if (outputIsDir && !resolvedOutput) return true;
    if (mode === 'watermark' && !options.watermarkText.trim()) return true;
    if (mode === 'crop' && options.endFrame <= options.startFrame) return true;
    return false;
  }, [run.status, inputs.length, outputIsDir, resolvedOutput, mode, options.watermarkText, options.startFrame, options.endFrame]);

  const set = useCallback(
    <K extends keyof ModeOptions>(k: K, v: ModeOptions[K]) =>
      setOptions((prev) => ({ ...prev, [k]: v })),
    [],
  );

  // ---------------------------------------------------------------------------
  // Run handler — dispatches to the appropriate Tauri command per mode.
  // ---------------------------------------------------------------------------
  const handleStart = useCallback(async () => {
    if (startDisabled) return;
    setRun({ status: 'running', message: t('common.processing') });
    setResultPath(null);
    setResultFrames(null);

    const input = inputs[0]?.path ?? '';
    const inputPaths = inputs.map((x) => x.path);
    const out = resolvedOutput;

    try {
      if (mode === 'extract') {
        const frames = await invoke<string[]>('gif_extract_frames', {
          input,
          outputDir: out,
          interval: options.interval,
        });
        setResultPath(frames[0] ?? null);
        setResultIsVideo(false);
        setResultFrames(frames.length);
        setRun({
          status: 'done',
          message: `${t('status.done')} · ${frames.length} ${t('modules.gif-studio.extractFrames')}`,
        });
      } else if (mode === 'compose') {
        const res = await invoke<GifResult>('gif_compose', {
          inputs: inputPaths,
          output: out,
          opts: {
            fps: options.fps,
            loop_count: options.loopCount,
            width: options.width || null,
          },
        });
        setResultPath(res.output);
        setResultIsVideo(false);
        setResultFrames(res.frame_count);
        setRun({
          status: 'done',
          message: `${t('status.done')} · ${res.frame_count}f / ${res.width}×${res.height}`,
        });
      } else if (mode === 'optimize') {
        const res = await invoke<GifResult>('gif_optimize', {
          input,
          output: out,
          opts: {
            palette_colors: options.paletteColors,
            drop_frames: options.dropFrames,
          },
        });
        setResultPath(res.output);
        setResultIsVideo(false);
        setResultFrames(res.frame_count);
        setRun({
          status: 'done',
          message: `${t('status.done')} · ${res.frame_count}f`,
        });
      } else if (mode === 'reverse') {
        const res = await invoke<GifResult>('gif_reverse', {
          input,
          output: out,
        });
        setResultPath(res.output);
        setResultIsVideo(false);
        setResultFrames(res.frame_count);
        setRun({ status: 'done', message: t('status.done') });
      } else if (mode === 'speed') {
        const res = await invoke<GifResult>('gif_speed', {
          input,
          output: out,
          factor: options.speedFactor,
        });
        setResultPath(res.output);
        setResultIsVideo(false);
        setResultFrames(res.frame_count);
        setRun({
          status: 'done',
          message: `${t('status.done')} · ${res.frame_count}f`,
        });
      } else if (mode === 'crop') {
        const res = await invoke<GifResult>('gif_crop', {
          input,
          output: out,
          startFrame: options.startFrame,
          endFrame: options.endFrame,
        });
        setResultPath(res.output);
        setResultIsVideo(false);
        setResultFrames(res.frame_count);
        setRun({ status: 'done', message: t('status.done') });
      } else if (mode === 'watermark') {
        const res = await invoke<GifResult>('gif_watermark', {
          input,
          output: out,
          text: options.watermarkText,
          position: options.position,
          opacity: options.opacity,
        });
        setResultPath(res.output);
        setResultIsVideo(false);
        setResultFrames(res.frame_count);
        setRun({ status: 'done', message: t('status.done') });
      } else if (mode === 'toVideo') {
        await invoke('gif_to_video', {
          input,
          output: out,
          format: options.videoFormat,
        });
        setResultPath(out);
        setResultIsVideo(true);
        setResultFrames(null);
        setRun({ status: 'done', message: t('status.done') });
      }

      toast.success(t('toast.convertComplete'));
    } catch (e) {
      const message = errMessage(e);
      setRun({ status: 'error', message });
      toast.error(t('toast.convertFailed'));
    }
  }, [startDisabled, inputs, resolvedOutput, mode, options, t]);

  // Auto-derive endFrame from input filename hint is not feasible without
  // probing the GIF, so we just leave it as a manual field. When the user
  // switches to crop mode with both frames 0, nudge endFrame to 1 to avoid
  // the "end ≤ start" guard blocking the start button.
  useEffect(() => {
    if (mode === 'crop' && options.startFrame === 0 && options.endFrame === 0) {
      set('endFrame', 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // ---------------------------------------------------------------------------
  // Preview src — convertFileSrc may throw outside Tauri; fall back to raw.
  // ---------------------------------------------------------------------------
  const previewSrc = useMemo(() => {
    if (!resultPath) return '';
    try {
      return convertFileSrc(resultPath);
    } catch {
      return resultPath;
    }
  }, [resultPath]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const modeOptions = MODE_ORDER.map((m) => ({
    value: m,
    label: t(MODE_LABEL_KEY[m]),
  }));

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col gap-4 p-6">
      {/* Header */}
      <header className="flex flex-col gap-1">
        <h1
          className="text-[20px] font-semibold tracking-tight"
          style={{ color: 'var(--color-text)' }}
        >
          {t('modules.gif-studio.title')}
        </h1>
        <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
          {t('modules.gif-studio.pageDesc')}
        </p>
      </header>

      {/* Mode switcher */}
      <SegmentedControl
        fullWidth
        group="gif-studio-mode"
        options={modeOptions}
        value={mode}
        onChange={(v) => switchMode(v)}
        style={{ flexWrap: 'wrap' }}
      />

      {/* Body: drop zone + settings */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Drop zone */}
          <motion.div
            {...bind}
            className="relative flex min-h-[160px] flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed px-6 py-8"
            animate={{
              scale: isDragging ? 1.02 : 1,
              borderColor: isDragging
                ? 'var(--color-accent)'
                : 'var(--color-border)',
              backgroundColor: isDragging
                ? 'var(--color-accent-soft)'
                : 'var(--color-surface)',
            }}
            transition={spring}
          >
            {inputs.length === 0 ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <FolderOpen size={28} color="var(--color-text-muted)" />
                <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
                  {multiple
                    ? t('modules.gif-studio.selectImages')
                    : t('modules.gif-studio.selectGif')}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {accept.join(', ').toUpperCase()}
                </p>
              </div>
            ) : (
              <div className="flex w-full flex-col gap-1.5">
                {inputs.map((item) => (
                  <div
                    key={item.path}
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[12px]"
                    style={{
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-surface-2)',
                    }}
                  >
                    <span className="flex-1 truncate" style={{ color: 'var(--color-text)' }}>
                      {item.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove(item.path)}
                      aria-label={t('common.remove')}
                      className="shrink-0 rounded-[var(--radius-sm)] px-1.5 py-0.5 transition-colors duration-150"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>

          {/* Picker + clear buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={pickFiles}
              disabled={run.status === 'running'}
              className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
            >
              <FilePlus2 size={13} color="var(--color-accent)" />
              {multiple
                ? t('modules.gif-studio.selectImages')
                : t('modules.gif-studio.selectGif')}
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={inputs.length === 0 || run.status === 'running'}
              className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text-muted)',
              }}
            >
              <Eraser size={13} />
              {t('common.clear')}
            </button>
          </div>

          {/* Preview */}
          {previewSrc && (
            <div
              className="flex flex-col gap-2 rounded-[var(--radius-lg)] border p-3"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface)',
              }}
            >
              <span
                className="text-[12px] font-semibold uppercase tracking-wide"
                style={{ color: 'var(--color-text-muted)' }}
              >
                {t('modules.gif-studio.preview')}
                {resultFrames !== null && (
                  <span className="ml-2 font-normal" style={{ color: 'var(--color-text-subtle)' }}>
                    · {resultFrames}f
                  </span>
                )}
              </span>
              <div className="flex max-h-[280px] items-center justify-center overflow-hidden rounded-[var(--radius-md)]" style={{ backgroundColor: 'var(--color-surface-2)' }}>
                {resultIsVideo ? (
                  <video
                    src={previewSrc}
                    controls
                    autoPlay
                    loop
                    className="max-h-[260px] max-w-full"
                  />
                ) : (
                  <img
                    src={previewSrc}
                    alt={t('modules.gif-studio.preview')}
                    className="max-h-[260px] max-w-full object-contain"
                  />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Settings panel */}
        <aside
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
              {t(MODE_LABEL_KEY[mode])}
            </h2>

            {/* Per-mode options */}
            {mode === 'extract' && (
              <div className="flex flex-col gap-1.5">
                <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                  {t('modules.gif-studio.interval')}
                </span>
                <input
                  type="number"
                  min={1}
                  value={options.interval}
                  onChange={(e) => set('interval', Math.max(1, Number(e.target.value)))}
                  className={inputCls}
                  style={inputStyle}
                />
                <span className="text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {t('modules.gif-studio.intervalHint')}
                </span>
              </div>
            )}

            {mode === 'compose' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.fps')}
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
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.loopCount')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={options.loopCount}
                    onChange={(e) => set('loopCount', Math.max(0, Number(e.target.value)))}
                    className={inputCls}
                    style={inputStyle}
                  />
                  <span className="text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
                    {t('modules.gif-studio.loopInfinite')} = 0
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.width')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={options.width || ''}
                    onChange={(e) => set('width', Math.max(0, Number(e.target.value)))}
                    className={inputCls}
                    style={inputStyle}
                    placeholder="0"
                  />
                </div>
              </>
            )}

            {mode === 'optimize' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.paletteColors')}
                  </span>
                  <div className="flex gap-1.5">
                    {PALETTE_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => set('paletteColors', n)}
                        className="flex-1 rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] transition-colors duration-150"
                        style={{
                          borderColor:
                            options.paletteColors === n
                              ? 'var(--color-accent)'
                              : 'var(--color-border)',
                          backgroundColor:
                            options.paletteColors === n
                              ? 'var(--color-accent-soft)'
                              : 'var(--color-surface-2)',
                          color: 'var(--color-text)',
                          fontWeight: options.paletteColors === n ? 600 : 400,
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.dropFrames')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={options.dropFrames}
                    onChange={(e) => set('dropFrames', Math.max(1, Number(e.target.value)))}
                    className={inputCls}
                    style={inputStyle}
                  />
                  <span className="text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
                    1 = {t('modules.gif-studio.intervalHint').split('(')[0].trim()}
                  </span>
                </div>
              </>
            )}

            {mode === 'reverse' && (
              <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
                GIF → GIF（frames reversed）
              </p>
            )}

            {mode === 'speed' && (
              <div className="flex flex-col gap-1.5">
                <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                  {t('modules.gif-studio.speedFactor')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SPEED_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => set('speedFactor', n)}
                      className="rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] transition-colors duration-150"
                      style={{
                        borderColor:
                          options.speedFactor === n
                            ? 'var(--color-accent)'
                            : 'var(--color-border)',
                        backgroundColor:
                          options.speedFactor === n
                            ? 'var(--color-accent-soft)'
                            : 'var(--color-surface-2)',
                        color: 'var(--color-text)',
                        fontWeight: options.speedFactor === n ? 600 : 400,
                      }}
                    >
                      {n}×
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === 'crop' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.startFrame')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={options.startFrame}
                    onChange={(e) => set('startFrame', Math.max(0, Number(e.target.value)))}
                    className={inputCls}
                    style={inputStyle}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.endFrame')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={options.endFrame}
                    onChange={(e) => set('endFrame', Math.max(0, Number(e.target.value)))}
                    className={inputCls}
                    style={inputStyle}
                  />
                  {options.endFrame <= options.startFrame && (
                    <span className="text-[10px]" style={{ color: 'var(--color-error)' }}>
                      end &gt; start
                    </span>
                  )}
                </div>
              </div>
            )}

            {mode === 'watermark' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.watermarkText')}
                  </span>
                  <input
                    type="text"
                    value={options.watermarkText}
                    onChange={(e) => set('watermarkText', e.target.value)}
                    className={inputCls}
                    style={inputStyle}
                    placeholder="© 2026"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.position')}
                  </span>
                  <select
                    className={inputCls}
                    style={inputStyle}
                    value={options.position}
                    onChange={(e) => set('position', e.target.value)}
                  >
                    {POSITIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {t(p.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                    {t('modules.gif-studio.opacity')} · {Math.round(options.opacity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={options.opacity}
                    onChange={(e) => set('opacity', Number(e.target.value))}
                    style={{ accentColor: 'var(--color-accent)', width: '100%' }}
                  />
                </div>
              </>
            )}

            {mode === 'toVideo' && (
              <div className="flex flex-col gap-1.5">
                <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                  {t('modules.gif-studio.videoFormat')}
                </span>
                <div className="flex gap-1.5">
                  {(['mp4', 'webm'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => set('videoFormat', f)}
                      className="flex-1 rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] uppercase transition-colors duration-150"
                      style={{
                        borderColor:
                          options.videoFormat === f
                            ? 'var(--color-accent)'
                            : 'var(--color-border)',
                        backgroundColor:
                          options.videoFormat === f
                            ? 'var(--color-accent-soft)'
                            : 'var(--color-surface-2)',
                        color: 'var(--color-text)',
                        fontWeight: options.videoFormat === f ? 600 : 400,
                      }}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Output picker */}
            <div className="flex flex-col gap-1.5 border-t pt-3" style={{ borderColor: 'var(--color-border)' }}>
              <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                {t('modules.gif-studio.selectOutput')}
              </span>
              <button
                type="button"
                onClick={outputIsDir ? pickOutputDir : pickOutputFile}
                className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] transition-colors duration-150"
                style={inputStyle}
              >
                {outputIsDir ? (
                  <FolderOpen size={14} color="var(--color-accent)" />
                ) : (
                  <FileDown size={14} color="var(--color-accent)" />
                )}
                <span className="flex-1 truncate text-left">
                  {resolvedOutput || t('modules.gif-studio.selectOutput')}
                </span>
              </button>
              {!outputFile && inputs.length > 0 && (
                <span className="text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {t('common.outputSameSourceHint')}
                </span>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Footer: status + start button */}
      <footer className="flex flex-col gap-3">
        <AnimatePresence>
          {run.status !== 'idle' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div
                className="flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px]"
                style={{
                  borderColor:
                    run.status === 'error'
                      ? 'var(--color-error)'
                      : run.status === 'done'
                        ? 'var(--color-success)'
                        : 'var(--color-border)',
                  backgroundColor: 'var(--color-surface)',
                }}
              >
                {run.status === 'done' && (
                  <CheckCircle2 size={16} color="var(--color-success)" />
                )}
                {run.status === 'error' && (
                  <AlertCircle size={16} color="var(--color-error)" />
                )}
                <span className="flex-1 truncate" style={{ color: 'var(--color-text)' }}>
                  {run.message ?? t('common.processing')}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {run.status === 'error' && (
            <ErrorCard
              message={run.message}
              onRetry={handleStart}
              onDismiss={() => setRun({ status: 'idle' })}
            />
          )}
        </AnimatePresence>

        <div className="flex justify-end">
          <Button
            variant="primary"
            size="md"
            loading={run.status === 'running'}
            disabled={startDisabled}
            onClick={handleStart}
            icon={<Play size={14} />}
          >
            {t('common.convert')}
          </Button>
        </div>
      </footer>
    </div>
  );
}

export default GifStudioPage;
