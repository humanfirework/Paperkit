import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open } from '../../lib/dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { Binary, Copy, Check, Play, UploadCloud } from 'lucide-react';
import { Button, SegmentedControl, toast } from '../../components/ui';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';

// src/modules/base64-converter/Base64ConverterPage.tsx
// Task 5.6 — Convert an image to a Base64 string (data-url or raw). The
// backend `image_to_base64` command takes { input, opts }; opts carries the
// output format. The resulting string is shown in a textarea with a copy
// button.

type Base64Format = 'data-url' | 'raw';

interface Base64Opts {
  format: string;
}

interface Base64Result {
  base64: string;
  size: number;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const convertFileSrc = (path: string): string => {
  if (typeof window !== 'undefined' && 'isTauri' in window) {
    return `https://asset.localhost/${encodeURIComponent(path)}`;
  }
  return path;
};

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

export default function Base64ConverterPage() {
  const { t } = useTranslation();
  const [inputPath, setInputPath] = useState('');
  const [format, setFormat] = useState<Base64Format>('data-url');
  const [result, setResult] = useState<Base64Result | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const handleDrop = useCallback((paths: string[]) => {
    const img = paths.find((p) => IMAGE_EXT_RE.test(p));
    if (img) {
      setInputPath(img);
      setResult(null);
      setError('');
    }
  }, []);

  useTauriFileDrop({ onPaths: handleDrop });

  const pickInput = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: t('modules.base64-converter.image'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'] }],
      });
      if (typeof selected === 'string') {
        setInputPath(selected);
        setResult(null);
        setError('');
      }
    } catch {
      // ignore
    }
  }, [t]);

  const handleStart = useCallback(async () => {
    if (!inputPath) {
      toast.error(t('modules.base64-converter.inputRequired'));
      return;
    }
    setIsRunning(true);
    setError('');
    setResult(null);
    try {
      const opts: Base64Opts = { format };
      const res = await invoke<Base64Result>('image_to_base64', {
        input: inputPath,
        opts,
      });
      setResult(res);
      toast.success(t('modules.base64-converter.done'));
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setIsRunning(false);
    }
  }, [inputPath, format, t]);

  const handleCopy = useCallback(async () => {
    if (!result?.base64) return;
    try {
      await navigator.clipboard.writeText(result.base64);
      setCopied(true);
      toast.success(t('modules.base64-converter.copied'));
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t('modules.base64-converter.copyFailed'));
    }
  }, [result, t]);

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
          {t('modules.base64-converter.title')}
        </h1>
        <p
          className="text-[13px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.base64-converter.pageDesc')}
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
                  : t('modules.base64-converter.dropImageHere')}
              </span>
            </button>

            {inputPath && (
              <div
                className="overflow-hidden rounded-[var(--radius-md)] border"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <img
                  src={convertFileSrc(inputPath)}
                  alt="input"
                  style={{
                    width: '100%',
                    maxHeight: 160,
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span
                className="text-[12px] font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {t('modules.base64-converter.format')}
              </span>
              <SegmentedControl
                fullWidth
                group="base64-format"
                options={[
                  { value: 'data-url', label: t('modules.base64-converter.dataUrl') },
                  { value: 'raw', label: t('modules.base64-converter.raw') },
                ]}
                value={format}
                onChange={(v) => setFormat(v as Base64Format)}
              />
            </div>

            <Button
              variant="primary"
              size="md"
              loading={isRunning}
              disabled={!inputPath}
              onClick={handleStart}
              icon={<Play size={14} />}
            >
              {t('modules.base64-converter.start')}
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

        {/* Output column */}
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
            <AnimatePresence mode="wait">
              {result ? (
                <motion.div
                  key="b64-result"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="flex h-full flex-col gap-3"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[11px]"
                      style={{ color: 'var(--color-text-subtle)' }}
                    >
                      {formatSize(result.size)} · {result.base64.length} chars
                    </span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        borderColor: 'var(--color-border)',
                        color: 'var(--color-text)',
                        backgroundColor: 'var(--color-surface-2)',
                      }}
                    >
                      {copied ? (
                        <Check size={12} color="var(--color-success)" />
                      ) : (
                        <Copy size={12} color="var(--color-accent)" />
                      )}
                      {copied
                        ? t('modules.base64-converter.copied')
                        : t('modules.base64-converter.copy')}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={result.base64}
                    className="flex-1 resize-none rounded-[var(--radius-md)] border px-3 py-2 font-mono text-[11px] leading-relaxed outline-none"
                    style={{
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text)',
                      minHeight: 240,
                    }}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="b64-empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-1 flex-col items-center justify-center gap-2"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  <Binary size={48} />
                  <span className="text-[12px]">
                    {t('modules.base64-converter.previewEmpty')}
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
