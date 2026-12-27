import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open } from '../../lib/dialog';
import { useSettings } from '../../settings/useSettings';
import { readFile } from '@tauri-apps/plugin-fs';
import { FolderOpen, Image as ImageIcon } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import { useTauriFileDrop, basename, withoutExt } from '../_shared/useTauriFileDrop';
import {
  readLastInputDir,
  rememberInputPath,
  useOutputDir,
} from '../_shared/outputDir';
import {
  clampParallelJobs,
  makeUniqueName,
  runPool,
  useFfmpegBatch,
} from '../_shared/ffmpegBatch';
import type { ConversionStatus, FileItem } from '../_shared/types';

// src/modules/audio-converter/AudioConverterPage.tsx
// Stage 3.7 — FFmpeg-based audio transcoding. Builds the -acodec/-b:a/-ar/-af
// argument list, runs it through `invoke_ffmpeg`, then writes metadata via the
// `write_audio_metadata` Tauri command. FFmpeg progress arrives on the
// `ffmpeg://progress` channel, so we manage a local progress state here.

type AudioFormat = 'mp3' | 'flac' | 'wav' | 'aac' | 'ogg' | 'opus' | 'm4a';
type Bitrate = '128k' | '192k' | '256k' | '320k';
type SampleRate = '44100' | '48000' | '96000';

interface FFmpegResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  duration_ms: number;
}

const CODEC_MAP: Record<AudioFormat, string> = {
  mp3: 'libmp3lame',
  flac: 'flac',
  wav: 'pcm_s16le',
  aac: 'aac',
  ogg: 'libvorbis',
  opus: 'libopus',
  m4a: 'aac',
};

const LOSSY_FORMATS: AudioFormat[] = ['mp3', 'aac', 'ogg', 'opus', 'm4a'];

const isLossy = (fmt: AudioFormat): boolean => LOSSY_FORMATS.includes(fmt);

const fileToItem = (file: File, t: (key: string, opts?: Record<string, unknown>) => string): FileItem => {
  const path = (file as File & { path?: string }).path ?? '';
  return {
    id: `${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    path,
    size: file.size,
    status: 'pending',
    error: path ? undefined : t('common.pathMissingButton', { button: t('common.selectAudio') }),
  };
};

const pathToItem = (path: string): FileItem => ({
  id: path,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
});

const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
};

interface AudioMeta {
  title: string;
  artist: string;
  album: string;
}

export default function AudioConverterPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [outputFormat, setOutputFormat] = useState<AudioFormat>('mp3');
  const [bitrate, setBitrate] = useState<Bitrate>('320k');
  const [sampleRate, setSampleRate] = useState<SampleRate>('44100');
  const [normalize, setNormalize] = useState(false);
  const [fadeEnable, setFadeEnable] = useState(false);
  const [fadeInSec, setFadeInSec] = useState(2);
  const [fadeOutSec, setFadeOutSec] = useState(3);
  const [meta, setMeta] = useState<AudioMeta>({ title: '', artist: '', album: '' });
  const [coverPath, setCoverPath] = useState('');
  const [outputDir, setOutputDir] = useOutputDir('audio-converter');

  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    fileName?: string;
    status: ConversionStatus;
    message?: string;
  }>({ current: 0, total: 0, status: 'idle' });
  const [isRunning, setIsRunning] = useState(false);
  const batch = useFfmpegBatch(setProgress);

  const addPaths = useCallback((paths: string[]) => {
    const audioExts = ['.mp3', '.flac', '.wav', '.aac', '.ogg', '.opus', '.m4a'];
    const items = paths
      .filter((p) => audioExts.some((ext) => p.toLowerCase().endsWith(ext)))
      .map(pathToItem);
    if (items.length > 0) setFiles((prev) => [...prev, ...items]);
  }, []);

  const addFiles = useCallback((dropped: File[]) => {
    const audioExts = ['mp3', 'flac', 'wav', 'aac', 'ogg', 'opus', 'm4a'];
    const items = dropped
      .filter((f) => {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
        return audioExts.includes(ext);
      })
      .map((f) => fileToItem(f, t));
    if (items.length > 0) setFiles((prev) => [...prev, ...items]);
  }, [t]);

  useTauriFileDrop({ onPaths: addPaths });

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const pickAudio = useCallback(async () => {
    try {
      const selected = await open({
        multiple: true,
        defaultPath: readLastInputDir('audio-converter') || undefined,
        filters: [{ name: t('fileFilters.audio'), extensions: ['mp3', 'flac', 'wav', 'aac', 'ogg', 'opus', 'm4a'] }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.length > 0) rememberInputPath('audio-converter', paths[0]);
      addPaths(paths);
    } catch {
      // Silent.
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

  const pickCover = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: t('fileFilters.image'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      });
      if (typeof selected === 'string') setCoverPath(selected);
    } catch {
      // Silent.
    }
  }, [t]);

  const buildFilterChain = (duration: number | null): string | null => {
    const filters: string[] = [];
    if (normalize) filters.push('loudnorm');
    if (fadeEnable) {
      filters.push(`afade=in:d=${fadeInSec}`);
      if (duration && duration > fadeOutSec) {
        const st = Math.max(0, duration - fadeOutSec);
        filters.push(`afade=out:st=${st.toFixed(3)}:d=${fadeOutSec}`);
      }
    }
    return filters.length > 0 ? filters.join(',') : null;
  };

  const probeDuration = useCallback(async (path: string): Promise<number | null> => {
    try {
      const meta = await invoke<{ duration?: number }>('read_audio_metadata', { path });
      if (meta && typeof meta.duration === 'number') return meta.duration;
    } catch {
      // Best-effort — fade-out skipped if duration unknown.
    }
    return null;
  }, []);

  const onStart = useCallback(async () => {
    const fallbackDir = (() => {
      const p = files.find((f) => f.path)?.path ?? '';
      const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
      return idx > 0 ? p.slice(0, idx) : '';
    })();
    const targetDir = outputDir || fallbackDir;
    if (files.length === 0 || !targetDir || isRunning) return;

    setIsRunning(true);
    batch.begin(files.length);
    setProgress({ current: 0, total: files.length, fileName: files[0]?.name, status: 'running', message: t('common.preparing') });

    // Pre-read cover art once (shared across batch).
    let coverB64: string | undefined;
    if (coverPath) {
      try {
        const bytes = await readFile(coverPath);
        coverB64 = bytesToBase64(bytes);
      } catch {
        // Cover read failed — proceed without it.
      }
    }

    const metadataPayload: Record<string, unknown> = {};
    if (meta.title) metadataPayload.title = meta.title;
    if (meta.artist) metadataPayload.artist = meta.artist;
    if (meta.album) metadataPayload.album = meta.album;
    if (coverB64) metadataPayload.cover_b64 = coverB64;

    const codec = CODEC_MAP[outputFormat];
    const concurrency = clampParallelJobs(useSettings.getState().parallelJobs);
    const usedNames = new Set<string>();
    const runId = `${Date.now()}`;
    let succeeded = 0;

    await runPool(files, concurrency, async (file) => {
      const jobId = `${runId}-${file.id}`;
      if (!file.path) {
        setFiles((prev) =>
          prev.map((f) => (f.id === file.id ? { ...f, status: 'error', error: t('common.missingPath') } : f)),
        );
        return;
      }

      batch.add(jobId, file.name);
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? { ...f, status: 'processing' } : f)),
      );

      const outputPath = `${targetDir}/${makeUniqueName(withoutExt(file.name), outputFormat, usedNames)}`;

      try {
        const args: string[] = ['-i', file.path, '-vn', '-acodec', codec];
        if (isLossy(outputFormat)) {
          args.push('-b:a', bitrate);
        }
        args.push('-ar', sampleRate);

        const duration = await probeDuration(file.path);
        const filterChain = buildFilterChain(duration);
        if (filterChain) args.push('-af', filterChain);
        args.push(outputPath);

        const result = await invoke<FFmpegResult>('invoke_ffmpeg', { args, jobId });
        const ok = !!result?.ok;
        const errorMsg = ok ? undefined : (result?.stderr?.slice(-200) || t('common.ffmpegFailed'));

        // Write metadata after successful transcode.
        if (ok && Object.keys(metadataPayload).length > 0) {
          try {
            await invoke('write_audio_metadata', {
              path: outputPath,
              metadata: metadataPayload,
            });
          } catch {
            // Metadata write is best-effort — don't fail the run.
          }
        }

        if (ok) succeeded += 1;
        setFiles((prev) =>
          prev.map((f) =>
            f.id === file.id
              ? {
                  ...f,
                  status: ok ? 'done' : 'error',
                  error: errorMsg,
                  ...(ok ? { outputPath } : {}),
                }
              : f,
          ),
        );
      } catch (e) {
        const errorMsg = e instanceof Error ? e.message : String(e);
        setFiles((prev) =>
          prev.map((f) => (f.id === file.id ? { ...f, status: 'error', error: errorMsg } : f)),
        );
      } finally {
        batch.complete(jobId);
      }
    });
    batch.end();

    setProgress((prev) => ({
      ...prev,
      current: files.length,
      total: files.length,
      message: t('common.done'),
      status: succeeded > 0 ? 'done' : 'error',
    }));
    setIsRunning(false);
  }, [files, outputDir, outputFormat, bitrate, sampleRate, normalize, fadeEnable, fadeInSec, fadeOutSec, meta, coverPath, isRunning, probeDuration, batch, t]);

  const hasFallback = files.some((f) => f.path);
  const startDisabled = files.length === 0 || (!outputDir && !hasFallback) || isRunning;
  const lossy = isLossy(outputFormat);

  const settingsPanel = (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
          {t('common.outputFormat')}
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {(['mp3', 'flac', 'wav', 'aac', 'ogg', 'opus', 'm4a'] as AudioFormat[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setOutputFormat(fmt)}
              className="rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium uppercase transition-colors duration-150"
              style={{
                borderColor: outputFormat === fmt ? 'var(--color-accent)' : 'var(--color-border)',
                backgroundColor: outputFormat === fmt ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
                color: outputFormat === fmt ? 'var(--color-accent)' : 'var(--color-text)',
              }}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      {lossy && (
        <div>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
            {t('modules.audio-converter.bitrate')}
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {(['128k', '192k', '256k', '320k'] as Bitrate[]).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBitrate(b)}
                className="rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors duration-150"
                style={{
                  borderColor: bitrate === b ? 'var(--color-accent)' : 'var(--color-border)',
                  backgroundColor: bitrate === b ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
                  color: bitrate === b ? 'var(--color-accent)' : 'var(--color-text)',
                }}
              >
                {b}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
          {t('modules.audio-converter.sampleRate')}
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {(['44100', '48000', '96000'] as SampleRate[]).map((sr) => (
            <button
              key={sr}
              type="button"
              onClick={() => setSampleRate(sr)}
              className="rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors duration-150"
              style={{
                borderColor: sampleRate === sr ? 'var(--color-accent)' : 'var(--color-border)',
                backgroundColor: sampleRate === sr ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
                color: sampleRate === sr ? 'var(--color-accent)' : 'var(--color-text)',
              }}
            >
              {sr}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px]" style={{ color: 'var(--color-text)' }}>
          <input
            type="checkbox"
            checked={normalize}
            onChange={(e) => setNormalize(e.target.checked)}
            className="accent-[var(--color-accent)]"
          />
          {t('modules.audio-converter.normalize')}
        </label>
      </div>

      <div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px]" style={{ color: 'var(--color-text)' }}>
          <input
            type="checkbox"
            checked={fadeEnable}
            onChange={(e) => setFadeEnable(e.target.checked)}
            className="accent-[var(--color-accent)]"
          />
          {t('modules.audio-converter.fade')}
        </label>
        {fadeEnable && (
          <div className="mt-2 flex flex-col gap-2">
            <label className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {t('modules.audio-converter.fadeIn')}
              <input
                type="number"
                min={0}
                step={0.5}
                value={fadeInSec}
                onChange={(e) => setFadeInSec(Number(e.target.value) || 0)}
                className="w-16 rounded-[var(--radius-sm)] border px-2 py-1 text-[12px]"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
              />
              {t('common.seconds')}
            </label>
            <label className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {t('modules.audio-converter.fadeOut')}
              <input
                type="number"
                min={0}
                step={0.5}
                value={fadeOutSec}
                onChange={(e) => setFadeOutSec(Number(e.target.value) || 0)}
                className="w-16 rounded-[var(--radius-sm)] border px-2 py-1 text-[12px]"
                style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
              />
              {t('common.seconds')}
            </label>
          </div>
        )}
      </div>

      <div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
          {t('modules.audio-converter.metadata')}
        </p>
        <div className="flex flex-col gap-1.5">
          <input
            type="text"
            placeholder={t('modules.audio-converter.titlePlaceholder')}
            value={meta.title}
            onChange={(e) => setMeta((m) => ({ ...m, title: e.target.value }))}
            className="rounded-[var(--radius-sm)] border px-2 py-1 text-[12px]"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
          />
          <input
            type="text"
            placeholder={t('modules.audio-converter.artistPlaceholder')}
            value={meta.artist}
            onChange={(e) => setMeta((m) => ({ ...m, artist: e.target.value }))}
            className="rounded-[var(--radius-sm)] border px-2 py-1 text-[12px]"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
          />
          <input
            type="text"
            placeholder={t('modules.audio-converter.albumPlaceholder')}
            value={meta.album}
            onChange={(e) => setMeta((m) => ({ ...m, album: e.target.value }))}
            className="rounded-[var(--radius-sm)] border px-2 py-1 text-[12px]"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
          />
          <button
            type="button"
            onClick={pickCover}
            className="flex items-center gap-2 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[11px] transition-colors duration-150"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
          >
            <ImageIcon size={12} color="var(--color-accent)" />
            <span className="truncate">{coverPath ? basename(coverPath) : t('modules.audio-converter.selectCover')}</span>
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
          {t('common.outputDir')}
        </p>
        <button
          type="button"
          onClick={pickOutputDir}
          className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px] transition-colors duration-150"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
        >
          <FolderOpen size={14} color="var(--color-accent)" />
          <span className="truncate">{outputDir || t('common.selectDirSameSource')}</span>
        </button>
      </div>
    </div>
  );

  const pickerSlot = (
    <button
      type="button"
      onClick={pickAudio}
      className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] font-medium transition-colors duration-150"
      style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
    >
      <FolderOpen size={13} color="var(--color-accent)" />
      {t('common.selectAudio')}
    </button>
  );

  return (
    <ConverterLayout
      title={t('modules.audio-converter.title')}
      description={t('modules.audio-converter.pageDesc')}
      accept=".mp3,.flac,.wav,.aac,.ogg,.opus,.m4a"
      onFiles={addFiles}
      files={files}
      onRemove={handleRemove}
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
