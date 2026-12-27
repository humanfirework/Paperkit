import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '../../lib/dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { Captions, FileDown, FolderOpen, Play, UploadCloud } from 'lucide-react';
import { Button, SegmentedControl, toast } from '../../components/ui';
import { spring, staggerContainer, staggerItem } from '../../lib/motion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';

// src/modules/subtitle-converter/SubtitleConverterPage.tsx
// Task 5.4 — Subtitle format converter. Pick a .srt/.ass/.vtt file, choose the
// output format, run `convert_subtitle`, then show the resulting entry count.

type SubtitleFormat = 'SRT' | 'ASS' | 'VTT';

interface SubtitleResult {
  output: string;
  entry_count: number;
}

const SUBTITLE_EXT_RE = /\.(srt|ass|vtt)$/i;

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const detectFormat = (path: string): SubtitleFormat | null => {
  const ext = path.split('.').pop()?.toLowerCase();
  if (ext === 'srt') return 'SRT';
  if (ext === 'ass') return 'ASS';
  if (ext === 'vtt') return 'VTT';
  return null;
};

export default function SubtitleConverterPage() {
  const { t } = useTranslation();
  const [inputPath, setInputPath] = useState('');
  const [outputPath, setOutputPath] = useState('');
  const [outputFormat, setOutputFormat] = useState<SubtitleFormat>('SRT');
  const [result, setResult] = useState<SubtitleResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState('');

  const handleDrop = useCallback((paths: string[]) => {
    const sub = paths.find((p) => SUBTITLE_EXT_RE.test(p));
    if (sub) {
      setInputPath(sub);
      setResult(null);
      setError('');
      const detected = detectFormat(sub);
      if (detected) {
        // Default the output format to a different one when possible.
        setOutputFormat(detected === 'SRT' ? 'VTT' : 'SRT');
      }
    }
  }, []);

  useTauriFileDrop({ onPaths: handleDrop });

  const pickInput = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: t('modules.subtitle-converter.subtitle'), extensions: ['srt', 'ass', 'vtt'] }],
      });
      if (typeof selected === 'string') {
        setInputPath(selected);
        setResult(null);
        setError('');
        const detected = detectFormat(selected);
        if (detected) {
          setOutputFormat(detected === 'SRT' ? 'VTT' : 'SRT');
        }
      }
    } catch {
      // ignore
    }
  }, [t]);

  const pickOutput = useCallback(async () => {
    try {
      const ext = outputFormat.toLowerCase();
      const path = await save({
        filters: [{ name: outputFormat, extensions: [ext] }],
      });
      if (typeof path === 'string') setOutputPath(path);
    } catch {
      // ignore
    }
  }, [outputFormat]);

  const handleStart = useCallback(async () => {
    if (!inputPath) {
      toast.error(t('modules.subtitle-converter.inputRequired'));
      return;
    }
    if (!outputPath) {
      toast.error(t('modules.subtitle-converter.outputRequired'));
      return;
    }
    setIsRunning(true);
    setError('');
    setResult(null);
    try {
      const res = await invoke<SubtitleResult>('convert_subtitle', {
        input: inputPath,
        output: outputPath,
        outputFormat: outputFormat.toLowerCase(),
      });
      setResult(res);
      toast.success(t('modules.subtitle-converter.done'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setIsRunning(false);
    }
  }, [inputPath, outputPath, outputFormat, t]);

  const inputFormat = inputPath ? detectFormat(inputPath) : null;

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
          {t('modules.subtitle-converter.title')}
        </h1>
        <p
          className="text-[13px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.subtitle-converter.pageDesc')}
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
                  : t('modules.subtitle-converter.dropSubtitleHere')}
              </span>
              {inputFormat && (
                <span
                  className="rounded-[var(--radius-full)] px-2 py-0.5 text-[10px] font-semibold uppercase"
                  style={{
                    backgroundColor: 'var(--color-accent-soft)',
                    color: 'var(--color-accent)',
                  }}
                >
                  {inputFormat}
                </span>
              )}
            </button>

            <div className="flex flex-col gap-1.5">
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {t('modules.subtitle-converter.outputFormat')}
              </span>
              <SegmentedControl
                fullWidth
                group="subtitle-format"
                options={[
                  { value: 'SRT', label: 'SRT' },
                  { value: 'ASS', label: 'ASS' },
                  { value: 'VTT', label: 'VTT' },
                ]}
                value={outputFormat}
                onChange={(v) => setOutputFormat(v as SubtitleFormat)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {t('modules.subtitle-converter.outputPath')}
              </span>
              <button
                type="button"
                onClick={pickOutput}
                className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px]"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
              >
                <FileDown size={14} color="var(--color-accent)" />
                <span className="flex-1 truncate text-left">
                  {outputPath || t('modules.subtitle-converter.outputPlaceholder')}
                </span>
              </button>
            </div>

            <Button
              variant="primary"
              size="md"
              loading={isRunning}
              disabled={!inputPath || !outputPath}
              onClick={handleStart}
              icon={<Play size={14} />}
            >
              {t('modules.subtitle-converter.start')}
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

        {/* Result column */}
        <motion.div
          variants={staggerItem}
          className="flex min-w-0 flex-1 flex-col gap-3"
        >
          <div
            className="flex flex-1 items-center justify-center rounded-[var(--radius-lg)] border p-6"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            <AnimatePresence mode="wait">
              {result ? (
                <motion.div
                  key="sub-result"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={spring}
                  className="flex w-full max-w-md flex-col gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)]"
                      style={{ backgroundColor: 'var(--color-accent-soft)' }}
                    >
                      <Captions size={24} color="var(--color-accent)" />
                    </div>
                    <div className="flex flex-col">
                      <span
                        className="text-[14px] font-semibold"
                        style={{ color: 'var(--color-text)' }}
                      >
                        {t('modules.subtitle-converter.entryCount', { count: result.entry_count })}
                      </span>
                      <span
                        className="text-[11px]"
                        style={{ color: 'var(--color-text-subtle)' }}
                      >
                        {basename(result.output)}
                      </span>
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px]"
                    style={{
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text)',
                    }}
                  >
                    <FolderOpen size={14} color="var(--color-accent)" />
                    <span className="flex-1 truncate">{result.output}</span>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="sub-empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col items-center gap-2"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  <Captions size={56} />
                  <span className="text-[12px]">
                    {t('modules.subtitle-converter.previewEmpty')}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
