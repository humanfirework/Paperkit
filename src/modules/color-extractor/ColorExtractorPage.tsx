import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open } from '../../lib/dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Palette, Play, UploadCloud } from 'lucide-react';
import { Button, Slider, toast } from '../../components/ui';
import { spring, staggerContainer, staggerItem } from '../../lib/motion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';

// src/modules/color-extractor/ColorExtractorPage.tsx
// Task 5.5 — Pick an image, choose how many colors to extract, then display
// the palette as clickable swatches with HEX codes (click → clipboard).

interface PaletteEntry {
  hex: string;
  rgb: [number, number, number];
  count?: number;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp)$/i;

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const convertFileSrc = (path: string): string => {
  if (typeof window !== 'undefined' && 'isTauri' in window) {
    return `https://asset.localhost/${encodeURIComponent(path)}`;
  }
  return path;
};

export default function ColorExtractorPage() {
  const { t } = useTranslation();
  const [inputPath, setInputPath] = useState('');
  const [count, setCount] = useState(8);
  const [palette, setPalette] = useState<PaletteEntry[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  const handleDrop = useCallback((paths: string[]) => {
    const img = paths.find((p) => IMAGE_EXT_RE.test(p));
    if (img) {
      setInputPath(img);
      setPalette([]);
      setError('');
    }
  }, []);

  useTauriFileDrop({ onPaths: handleDrop });

  const pickInput = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: t('modules.color-extractor.image'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }],
      });
      if (typeof selected === 'string') {
        setInputPath(selected);
        setPalette([]);
        setError('');
      }
    } catch {
      // ignore
    }
  }, [t]);

  const handleStart = useCallback(async () => {
    if (!inputPath) {
      toast.error(t('modules.color-extractor.inputRequired'));
      return;
    }
    setIsRunning(true);
    setError('');
    setPalette([]);
    try {
      const res = await invoke<PaletteEntry[]>('extract_palette', {
        input: inputPath,
        count,
      });
      setPalette(res);
      if (res.length === 0) {
        setError(t('modules.color-extractor.empty'));
      } else {
        toast.success(t('modules.color-extractor.done'));
      }
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setIsRunning(false);
    }
  }, [inputPath, count, t]);

  const copyHex = useCallback(
    async (hex: string) => {
      try {
        await navigator.clipboard.writeText(hex);
        setCopied(hex);
        toast.success(t('modules.color-extractor.copied', { hex }));
        window.setTimeout(() => setCopied(null), 1500);
      } catch {
        toast.error(t('modules.color-extractor.copyFailed'));
      }
    },
    [t],
  );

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
          {t('modules.color-extractor.title')}
        </h1>
        <p
          className="text-[13px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.color-extractor.pageDesc')}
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
                  : t('modules.color-extractor.dropImageHere')}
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

            <Slider
              label={t('modules.color-extractor.count')}
              value={count}
              min={4}
              max={12}
              step={1}
              onChange={setCount}
              format={(v) => `${v}`}
            />

            <Button
              variant="primary"
              size="md"
              loading={isRunning}
              disabled={!inputPath}
              onClick={handleStart}
              icon={<Play size={14} />}
            >
              {t('modules.color-extractor.start')}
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

        {/* Palette column */}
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
            {palette.length === 0 ? (
              <div
                className="flex flex-1 flex-col items-center justify-center gap-2"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                <Palette size={48} />
                <span className="text-[12px]">
                  {t('modules.color-extractor.previewEmpty')}
                </span>
              </div>
            ) : (
              <div className="grid flex-1 grid-cols-2 gap-3 overflow-auto sm:grid-cols-3 md:grid-cols-4">
                <AnimatePresence initial={false}>
                  {palette.map((entry, i) => {
                    const isCopied = copied === entry.hex;
                    return (
                      <motion.button
                        key={`${entry.hex}-${i}`}
                        layout
                        initial={{ opacity: 0, scale: 0.92 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.92 }}
                        transition={spring}
                        type="button"
                        onClick={() => copyHex(entry.hex)}
                        className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border p-2 text-left transition-colors"
                        style={{
                          borderColor: 'var(--color-border)',
                          backgroundColor: 'var(--color-surface-2)',
                          cursor: 'pointer',
                        }}
                      >
                        <div
                          className="flex h-16 items-center justify-center rounded-[var(--radius-sm)]"
                          style={{ backgroundColor: entry.hex }}
                        >
                          {isCopied && (
                            <motion.span
                              initial={{ scale: 0.6, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={spring}
                              style={{
                                backgroundColor: 'rgba(255,255,255,0.85)',
                                color: '#000',
                                borderRadius: 'var(--radius-full)',
                                padding: 4,
                                display: 'inline-flex',
                              }}
                            >
                              <Check size={14} />
                            </motion.span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="font-mono text-[11px] font-semibold uppercase"
                            style={{ color: 'var(--color-text)' }}
                          >
                            {entry.hex}
                          </span>
                          <Copy
                            size={12}
                            color="var(--color-text-subtle)"
                          />
                        </div>
                      </motion.button>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
          </div>

          {palette.length > 0 && (
            <p
              className="text-[11px]"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {t('modules.color-extractor.copyHint')}
            </p>
          )}
        </motion.div>
      </div>
    </motion.div>
  );
}
