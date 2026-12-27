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

// src/modules/video-to-audio/VideoToAudioPage.tsx
// Extract the audio track from a video into MP3 / AAC / FLAC / WAV.
// Args: ['-i', input, '-vn', '-c:a', codec, '-b:a', bitrate, output] run via
// `invoke_ffmpeg`.

type AudioFormat = 'MP3' | 'AAC' | 'FLAC' | 'WAV';

interface AudioOptions {
  format: AudioFormat;
  bitrate: string;
  outputDir: string;
}

interface FFmpegResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  duration_ms: number;
}

const AUDIO_FORMATS: AudioFormat[] = ['MP3', 'AAC', 'FLAC', 'WAV'];

const BITRATES = ['128k', '192k', '256k', '320k'];

const CODECS: Record<AudioFormat, { codec: string; ext: string; lossy: boolean }> = {
  MP3: { codec: 'libmp3lame', ext: 'mp3', lossy: true },
  AAC: { codec: 'aac', ext: 'm4a', lossy: true },
  FLAC: { codec: 'flac', ext: 'flac', lossy: false },
  WAV: { codec: 'pcm_s16le', ext: 'wav', lossy: false },
};

const DEFAULT_OPTIONS: AudioOptions = {
  format: 'MP3',
  bitrate: '320k',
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

const VIDEO_EXT_RE = /\.(mp4|webm|mkv|mov|avi|m4v|flv|wmv|ts|mp3|aac|flac|wav|m4a)$/i;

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

const buildArgs = (input: string, output: string, o: AudioOptions): string[] => {
  const codec = CODECS[o.format];
  const args: string[] = ['-i', input, '-vn', '-c:a', codec.codec];
  if (codec.lossy && o.bitrate) args.push('-b:a', o.bitrate);
  args.push(output);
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

export default function VideoToAudioPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [options, setOptions] = useState<AudioOptions>(() => ({
    ...DEFAULT_OPTIONS,
    outputDir:
      readLastOutputDir('video-to-audio') ||
      useSettings.getState().defaultOutputDir,
  }));
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL_PROGRESS);
  const [isRunning, setIsRunning] = useState(false);
  const batch = useFfmpegBatch(setProgress);

  const set = useCallback(
    <K extends keyof AudioOptions>(k: K, v: AudioOptions[K]) =>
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
        defaultPath: readLastInputDir('video-to-audio') || undefined,
        filters: [
          {
            name: t('fileFilters.videoAudio'),
            extensions: [
              'mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v', 'flv', 'wmv', 'ts',
              'mp3', 'aac', 'flac', 'wav', 'm4a',
            ],
          },
        ],
      });
      if (!result) return;
      const paths = Array.isArray(result) ? result : [result];
      if (paths.length > 0) rememberInputPath('video-to-audio', paths[0]);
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
        rememberOutputDir('video-to-audio', dir);
      }
    } catch {
      // ignore
    }
  }, [set, options.outputDir]);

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

  const codec = CODECS[options.format];

  return (
    <ConverterLayout
      title={t('modules.video-to-audio.title')}
      description={t('modules.video-to-audio.pageDesc')}
      accept=".mp4,.webm,.mkv,.mov,.avi,.m4v,.flv,.wmv,.ts,.mp3,.aac,.flac,.wav,.m4a"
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
              onChange={(e) => set('format', e.target.value as AudioFormat)}
            >
              {AUDIO_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          {codec.lossy && (
            <div className="flex flex-col gap-1.5">
              <span className={labelCls} style={{ color: 'var(--color-text)' }}>
                {t('modules.video-to-audio.audioBitrate')}
              </span>
              <select
                className={inputCls}
                style={inputStyle}
                value={options.bitrate}
                onChange={(e) => set('bitrate', e.target.value)}
              >
                {BITRATES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          )}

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
