import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open } from '../../lib/dialog';
import {
  readLastInputDir,
  rememberInputPath,
  resolveOutputDir,
  useOutputDir,
} from '../_shared/outputDir';
import { AnimatePresence, motion } from 'framer-motion';
import { Film, FolderOpen, Play, UploadCloud } from 'lucide-react';
import { Button, SegmentedControl, Slider, toast } from '../../components/ui';
import { spring, staggerContainer, staggerItem } from '../../lib/motion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';

// src/modules/video-thumbnailer/VideoThumbnailerPage.tsx
// Task 5.3 — Generate N thumbnails or a single sprite sheet from a video.
// `generate_thumbnails` is invoked with { input, outputDir, opts } where opts
// carries count, mode (even | sprite) and width.

type ThumbMode = 'even' | 'sprite';

interface ThumbOpts {
  count: number;
  mode: string;
  width: number;
}

interface ThumbResult {
  outputs: string[];
  sprite?: string;
}

const VIDEO_EXT_RE = /\.(mp4|webm|mkv|mov)$/i;

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const convertFileSrc = (path: string): string => {
  if (typeof window !== 'undefined' && 'isTauri' in window) {
    return `https://asset.localhost/${encodeURIComponent(path)}`;
  }
  return path;
};

export default function VideoThumbnailerPage() {
  const { t } = useTranslation();
  const [inputPath, setInputPath] = useState('');
  const [outputDir, setOutputDir] = useOutputDir('video-thumbnailer');
  const [count, setCount] = useState(10);
  const [mode, setMode] = useState<ThumbMode>('even');
  const [width, setWidth] = useState(320);
  const [result, setResult] = useState<ThumbResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState('');

  const handleDrop = useCallback((paths: string[]) => {
    const video = paths.find((p) => VIDEO_EXT_RE.test(p));
    if (video) {
      setInputPath(video);
      setResult(null);
      setError('');
    }
  }, []);

  useTauriFileDrop({ onPaths: handleDrop });

  const pickInput = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        defaultPath: readLastInputDir('video-thumbnailer') || undefined,
        filters: [{ name: t('modules.video-thumbnailer.video'), extensions: ['mp4', 'webm', 'mkv', 'mov'] }],
      });
      if (typeof selected === 'string') {
        rememberInputPath('video-thumbnailer', selected);
        setInputPath(selected);
        setResult(null);
        setError('');
      }
    } catch {
      // ignore
    }
  }, [t]);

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
    if (!inputPath) {
      toast.error(t('modules.video-thumbnailer.inputRequired'));
      return;
    }
    // Empty picker = same directory as the source video.
    const targetDir = resolveOutputDir(outputDir, [inputPath]);
    if (!targetDir) {
      toast.error(t('modules.video-thumbnailer.outputRequired'));
      return;
    }
    setIsRunning(true);
    setError('');
    setResult(null);
    try {
      const opts: ThumbOpts = { count, mode, width };
      const res = await invoke<ThumbResult>('generate_thumbnails', {
        input: inputPath,
        outputDir: targetDir,
        opts,
      });
      setResult(res);
      toast.success(t('modules.video-thumbnailer.done'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setIsRunning(false);
    }
  }, [inputPath, outputDir, count, mode, width, t]);

  const previewItems: string[] = result
    ? mode === 'sprite' && result.sprite
      ? [result.sprite]
      : result.outputs
    : [];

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
          {t('modules.video-thumbnailer.title')}
        </h1>
        <p
          className="text-[13px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.video-thumbnailer.pageDesc')}
        </p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        {/* Settings column */}
        <motion.aside
          variants={staggerItem}
          className="w-full shrink-0 rounded-[var(--radius-lg)] border p-4 lg:w-[300px]"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={pickInput}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed px-4 py-6 text-center transition-colors"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text-muted)',
              }}
            >
              <UploadCloud size={26} color="var(--color-accent)" />
              <span className="text-[12px]">
                {inputPath
                  ? basename(inputPath)
                  : t('modules.video-thumbnailer.dropVideoHere')}
              </span>
            </button>

            <div className="flex flex-col gap-1.5">
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {t('modules.video-thumbnailer.mode')}
              </span>
              <SegmentedControl
                fullWidth
                group="thumb-mode"
                options={[
                  { value: 'even', label: t('modules.video-thumbnailer.modeEven') },
                  { value: 'sprite', label: t('modules.video-thumbnailer.modeSprite') },
                ]}
                value={mode}
                onChange={(v) => setMode(v as ThumbMode)}
              />
            </div>

            <Slider
              label={t('modules.video-thumbnailer.count')}
              value={count}
              min={1}
              max={50}
              step={1}
              onChange={setCount}
              format={(v) => `${v}`}
              disabled={mode === 'sprite'}
            />

            <Slider
              label={t('modules.video-thumbnailer.width')}
              value={width}
              min={80}
              max={1280}
              step={20}
              onChange={setWidth}
              format={(v) => `${v}px`}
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
              disabled={!inputPath}
              onClick={handleStart}
              icon={<Play size={14} />}
            >
              {t('modules.video-thumbnailer.start')}
            </Button>

            {error && (
              <p
                className="text-[11px]"
                style={{ color: 'var(--color-error)' }}
              >
                {error}
              </p>
            )}
          </div>
        </motion.aside>

        {/* Preview grid */}
        <motion.div
          variants={staggerItem}
          className="flex min-w-0 flex-1 flex-col gap-3"
        >
          <div
            className="flex flex-1 flex-col overflow-hidden rounded-[var(--radius-lg)] border p-4"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {previewItems.length === 0 ? (
              <div
                className="flex flex-1 flex-col items-center justify-center gap-2"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                <Film size={48} />
                <span className="text-[12px]">
                  {t('modules.video-thumbnailer.previewEmpty')}
                </span>
              </div>
            ) : mode === 'sprite' ? (
              <div className="flex flex-1 items-center justify-center overflow-auto">
                <img
                  src={convertFileSrc(previewItems[0])}
                  alt="sprite"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    borderRadius: 'var(--radius-md)',
                  }}
                />
              </div>
            ) : (
              <div className="grid flex-1 grid-cols-2 gap-3 overflow-auto sm:grid-cols-3 md:grid-cols-4">
                <AnimatePresence initial={false}>
                  {previewItems.map((p, i) => (
                    <motion.div
                      key={p}
                      layout
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.92 }}
                      transition={spring}
                      className="flex flex-col gap-1"
                    >
                      <div
                        className="aspect-video overflow-hidden rounded-[var(--radius-md)] border"
                        style={{
                          borderColor: 'var(--color-border)',
                          backgroundColor: 'var(--color-surface-2)',
                        }}
                      >
                        <img
                          src={convertFileSrc(p)}
                          alt={`thumb-${i + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span
                        className="text-[10px]"
                        style={{ color: 'var(--color-text-subtle)' }}
                      >
                        #{i + 1} · {basename(p)}
                      </span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>

          {result && (
            <p
              className="text-[11px]"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {mode === 'sprite'
                ? t('modules.video-thumbnailer.spriteSummary', { count: result.outputs.length })
                : t('modules.video-thumbnailer.evenSummary', { count: result.outputs.length })}
            </p>
          )}
        </motion.div>
      </div>
    </motion.div>
  );
}
