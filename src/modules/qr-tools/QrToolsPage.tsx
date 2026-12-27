import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '../../lib/dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { FileImage, FolderOpen, Play, QrCode, UploadCloud } from 'lucide-react';
import { Button, SegmentedControl, Slider, toast } from '../../components/ui';
import { spring, staggerContainer, staggerItem } from '../../lib/motion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';

// src/modules/qr-tools/QrToolsPage.tsx
// Task 5.1 — QR generator + parser. Generate mode writes a QR image to a
// user-chosen output path via `qr_generate`; Parse mode reads a QR image
// via `qr_parse` and displays the decoded text + detected format badge.

type Mode = 'generate' | 'parse';
type QrFormat = 'PNG' | 'SVG';
type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';

interface QrGenerateOpts {
  content: string;
  format: string;
  size: number;
  error_correction: string;
  margin: number;
}

interface QrParseResult {
  text: string;
  format: string;
}

const errMessage = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

const convertFileSrc = (path: string): string => {
  // Tauri exposes a `convertFileSrc` helper, but importing it pulls in a
  // larger surface. Inline the protocol mapping for the dev-server fallback.
  if (typeof window !== 'undefined' && 'isTauri' in window) {
    return `https://asset.localhost/${encodeURIComponent(path)}`;
  }
  return path;
};

export default function QrToolsPage() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('generate');

  // --- Generate state ---
  const [content, setContent] = useState('');
  const [format, setFormat] = useState<QrFormat>('PNG');
  const [size, setSize] = useState(320);
  const [ec, setEc] = useState<ErrorCorrection>('M');
  const [margin, setMargin] = useState(4);
  const [outputPath, setOutputPath] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  // --- Parse state ---
  const [parseInput, setParseInput] = useState('');
  const [parseResult, setParseResult] = useState<QrParseResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState('');

  const handleDrop = useCallback((paths: string[]) => {
    const image = paths.find((p) => /\.(png|jpe?g|bmp|webp|gif)$/i.test(p));
    if (image) {
      setParseInput(image);
      setParseResult(null);
      setParseError('');
    }
  }, []);

  useTauriFileDrop({ onPaths: handleDrop });

  const pickOutput = useCallback(async () => {
    try {
      const ext = format === 'SVG' ? 'svg' : format.toLowerCase();
      const path = await save({
        filters: [{ name: format, extensions: [ext] }],
      });
      if (typeof path === 'string') setOutputPath(path);
    } catch {
      // dialog plugin unavailable in browser dev — ignore.
    }
  }, [format]);

  const pickParseInput = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: t('modules.qr-tools.image'), extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'gif'] }],
      });
      if (typeof selected === 'string') {
        setParseInput(selected);
        setParseResult(null);
        setParseError('');
      }
    } catch {
      // ignore
    }
  }, [t]);

  const handleGenerate = useCallback(async () => {
    if (!content.trim()) {
      toast.error(t('modules.qr-tools.contentRequired'));
      return;
    }
    if (!outputPath) {
      toast.error(t('modules.qr-tools.outputRequired'));
      return;
    }
    setIsGenerating(true);
    try {
      const opts: QrGenerateOpts = {
        content,
        format: format.toLowerCase(),
        size,
        error_correction: ec,
        margin,
      };
      await invoke('qr_generate', { opts, output: outputPath });
      setPreviewUrl(convertFileSrc(outputPath));
      toast.success(t('modules.qr-tools.generateDone'));
    } catch (err) {
      toast.error(errMessage(err));
    } finally {
      setIsGenerating(false);
    }
  }, [content, format, size, ec, margin, outputPath, t]);

  const handleParse = useCallback(async () => {
    if (!parseInput) {
      toast.error(t('modules.qr-tools.inputRequired'));
      return;
    }
    setIsParsing(true);
    setParseError('');
    setParseResult(null);
    try {
      const result = await invoke<QrParseResult>('qr_parse', {
        input: parseInput,
      });
      setParseResult(result);
    } catch (err) {
      const msg = errMessage(err);
      setParseError(msg.includes('not found') ? t('modules.qr-tools.noQrFound') : msg);
    } finally {
      setIsParsing(false);
    }
  }, [parseInput, t]);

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
          {t('modules.qr-tools.title')}
        </h1>
        <p
          className="text-[13px]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.qr-tools.pageDesc')}
        </p>
      </header>

      <motion.div variants={staggerItem}>
        <SegmentedControl
          fullWidth
          group="qr-tools-mode"
          options={[
            { value: 'generate', label: t('modules.qr-tools.generate') },
            { value: 'parse', label: t('modules.qr-tools.parse') },
          ]}
          value={mode}
          onChange={(v) => setMode(v as Mode)}
        />
      </motion.div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        {/* Settings column */}
        <motion.aside
          variants={staggerItem}
          className="w-full shrink-0 rounded-[var(--radius-lg)] border p-4 lg:w-[320px]"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          {mode === 'generate' ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--color-text)' }}
                >
                  {t('modules.qr-tools.content')}
                </span>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={t('modules.qr-tools.contentPlaceholder')}
                  rows={4}
                  className="w-full resize-none rounded-[var(--radius-md)] border px-3 py-2 text-[13px] outline-none focus:border-[var(--color-accent)]"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--color-text)' }}
                >
                  {t('modules.qr-tools.format')}
                </span>
                <SegmentedControl
                  fullWidth
                  group="qr-format"
                  options={[
                    { value: 'PNG', label: 'PNG' },
                    { value: 'SVG', label: 'SVG' },
                  ]}
                  value={format}
                  onChange={(v) => setFormat(v as QrFormat)}
                />
              </div>

              <Slider
                label={t('modules.qr-tools.size')}
                value={size}
                min={64}
                max={1024}
                step={16}
                onChange={setSize}
                format={(v) => `${v}px`}
              />

              <div className="flex flex-col gap-1.5">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--color-text)' }}
                >
                  {t('modules.qr-tools.errorCorrection')}
                </span>
                <SegmentedControl
                  fullWidth
                  group="qr-ec"
                  options={[
                    { value: 'L', label: 'L' },
                    { value: 'M', label: 'M' },
                    { value: 'Q', label: 'Q' },
                    { value: 'H', label: 'H' },
                  ]}
                  value={ec}
                  onChange={(v) => setEc(v as ErrorCorrection)}
                />
              </div>

              <Slider
                label={t('modules.qr-tools.margin')}
                value={margin}
                min={0}
                max={20}
                step={1}
                onChange={setMargin}
              />

              <div className="flex flex-col gap-1.5">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--color-text)' }}
                >
                  {t('modules.qr-tools.outputPath')}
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
                  <FolderOpen size={14} color="var(--color-accent)" />
                  <span className="flex-1 truncate text-left">
                    {outputPath || t('modules.qr-tools.outputPlaceholder')}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <button
                type="button"
                onClick={pickParseInput}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed px-4 py-8 text-center transition-colors"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text-muted)',
                }}
              >
                <UploadCloud size={28} color="var(--color-accent)" />
                <span className="text-[12px]">
                  {t('modules.qr-tools.dragImageHere')}
                </span>
              </button>

              {parseInput && (
                <div className="flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px]"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                  }}
                >
                  <FileImage size={14} color="var(--color-accent)" />
                  <span className="flex-1 truncate">{basename(parseInput)}</span>
                </div>
              )}
            </div>
          )}
        </motion.aside>

        {/* Preview / Result column */}
        <motion.div
          variants={staggerItem}
          className="flex min-w-0 flex-1 flex-col gap-3"
        >
          <div
            className="flex flex-1 items-center justify-center overflow-hidden rounded-[var(--radius-lg)] border p-6"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            <AnimatePresence mode="wait">
              {mode === 'generate' ? (
                <motion.div
                  key="gen-preview"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={spring}
                  className="flex flex-col items-center gap-3"
                >
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="QR"
                      style={{
                        maxWidth: '100%',
                        maxHeight: 360,
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: '#fff',
                      }}
                    />
                  ) : (
                    <div
                      className="flex flex-col items-center gap-2 py-12"
                      style={{ color: 'var(--color-text-subtle)' }}
                    >
                      <QrCode size={56} />
                      <span className="text-[12px]">
                        {t('modules.qr-tools.previewEmpty')}
                      </span>
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key="parse-result"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={spring}
                  className="flex w-full max-w-md flex-col gap-3"
                >
                  {parseError ? (
                    <div
                      className="rounded-[var(--radius-md)] border px-4 py-3 text-[13px]"
                      style={{
                        borderColor: 'var(--color-error)',
                        color: 'var(--color-error)',
                        backgroundColor: 'var(--color-surface-2)',
                      }}
                    >
                      {parseError}
                    </div>
                  ) : parseResult ? (
                    <>
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-[var(--radius-full)] px-2 py-0.5 text-[11px] font-semibold uppercase"
                          style={{
                            backgroundColor: 'var(--color-accent-soft)',
                            color: 'var(--color-accent)',
                          }}
                        >
                          {t('modules.qr-tools.formatDetected')}：{parseResult.format || '?'}
                        </span>
                      </div>
                      <pre
                        className="max-h-[280px] overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-md)] border px-3 py-2 text-[13px]"
                        style={{
                          borderColor: 'var(--color-border)',
                          backgroundColor: 'var(--color-surface-2)',
                          color: 'var(--color-text)',
                        }}
                      >
                        {parseResult.text}
                      </pre>
                    </>
                  ) : (
                    <div
                      className="flex flex-col items-center gap-2 py-12"
                      style={{ color: 'var(--color-text-subtle)' }}
                    >
                      <QrCode size={56} />
                      <span className="text-[12px]">
                        {t('modules.qr-tools.parseEmpty')}
                      </span>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex justify-end">
            <Button
              variant="primary"
              size="md"
              loading={mode === 'generate' ? isGenerating : isParsing}
              disabled={
                mode === 'generate'
                  ? !content.trim() || !outputPath
                  : !parseInput
              }
              onClick={mode === 'generate' ? handleGenerate : handleParse}
              icon={<Play size={14} />}
            >
              {mode === 'generate'
                ? t('modules.qr-tools.generate')
                : t('modules.qr-tools.parse')}
            </Button>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
