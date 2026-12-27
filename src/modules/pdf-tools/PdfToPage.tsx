import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, FileType2, Images, Sheet, UploadCloud } from 'lucide-react';
import { Button } from '../../components/ui';
import { toast } from '../../components/ui/Toast';
import { saveBlob } from '../../lib/saveBlob';
import {
  convertPdf,
  type PdfConvertMode,
  type PdfConvertResult,
  type PdfProgress,
} from './pdfConvert';

// src/modules/pdf-tools/PdfToPage.tsx
// Shared surface for PDF→Word / Excel / Images. Input is a normal file input
// so it works in both the Tauri webview and a plain browser; output goes
// through saveBlob().

const MODE_META: Record<
  PdfConvertMode,
  { moduleId: string; icon: typeof FileText }
> = {
  word: { moduleId: 'pdf-to-word', icon: FileType2 },
  excel: { moduleId: 'pdf-to-excel', icon: Sheet },
  images: { moduleId: 'pdf-to-images', icon: Images },
  markdown: { moduleId: 'pdf-to-markdown', icon: FileText },
};

const formatBytes = (n: number): string => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
};

export default function PdfToPage({ mode }: { mode: PdfConvertMode }) {
  const { t } = useTranslation();
  const meta = MODE_META[mode];
  const Icon = meta.icon;
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<PdfProgress | null>(null);
  const [result, setResult] = useState<PdfConvertResult | null>(null);
  const [scale, setScale] = useState(2);

  const title = t(`modules.${meta.moduleId}.title`, meta.moduleId);
  const description = t(`modules.${meta.moduleId}.desc`, '');

  const percent = useMemo(() => {
    if (!progress || progress.total === 0) return 0;
    return Math.round((progress.page / progress.total) * 100);
  }, [progress]);

  const acceptFile = useCallback((next: File | null) => {
    setFile(next);
    setResult(null);
    setProgress(null);
  }, []);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (!/\.pdf$/i.test(dropped.name)) {
      toast.error('仅支持 PDF 文件');
      return;
    }
    acceptFile(dropped);
  };

  const run = async () => {
    if (!file) {
      toast.info(t('pdfTo.empty'));
      return;
    }
    setBusy(true);
    setResult(null);
    setProgress({ page: 0, total: 1 });
    try {
      const out = await convertPdf(file, mode, { scale }, (p) => setProgress(p));
      setResult(out);
      toast.success(t('pdfTo.done'));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      toast.error(t('pdfTo.failed', { error: detail }), 7000);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!result) return;
    await saveBlob(result.blob, result.fileName);
  };

  return (
    <div className="mx-auto w-full max-w-[880px] px-8 py-8">
      <header className="mb-6 flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Icon size={20} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] font-semibold" style={{ color: 'var(--color-text)' }}>
            {title}
          </h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
            {description}
          </p>
        </div>
      </header>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
        className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border border-dashed px-6 py-10 text-center transition-colors duration-150"
        style={{
          borderColor: dragging ? 'var(--color-accent)' : 'var(--color-border-strong)',
          backgroundColor: dragging ? 'var(--color-accent-soft)' : 'var(--color-surface)',
        }}
      >
        <span
          className="flex h-12 w-12 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--color-surface-2)' }}
        >
          <UploadCloud size={20} style={{ color: 'var(--color-text-muted)' }} />
        </span>
        {file ? (
          <>
            <div className="text-[13px] font-medium" style={{ color: 'var(--color-text)' }}>
              {file.name}
            </div>
            <div className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {formatBytes(file.size)} · {t('pdfTo.replace')}
            </div>
          </>
        ) : (
          <div className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
            {t('pdfTo.pickHint')}
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => acceptFile(e.target.files?.[0] ?? null)}
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-4">
        {mode === 'images' && (
          <div className="flex items-center gap-2">
            <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {t('pdfTo.scale')}
            </span>
            <div
              className="flex items-center gap-0.5 rounded-[var(--radius-md)] p-0.5"
              style={{ backgroundColor: 'var(--color-surface-2)' }}
            >
              {[1, 2, 3].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScale(s)}
                  className="rounded-[var(--radius-sm)] px-2.5 py-1 text-[12px] transition-colors duration-150"
                  style={{
                    backgroundColor: scale === s ? 'var(--color-surface)' : 'transparent',
                    color: scale === s ? 'var(--color-text)' : 'var(--color-text-muted)',
                    boxShadow: scale === s ? 'var(--shadow-sm)' : undefined,
                  }}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
          {mode === 'images' ? t('pdfTo.noteImages') : t('pdfTo.noteText')}
        </p>
      </div>

      {busy && (
        <div className="mt-5">
          <div
            className="h-1 overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--color-surface-2)' }}
          >
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{ width: `${percent}%`, backgroundColor: 'var(--color-accent)' }}
            />
          </div>
          <p className="mt-2 text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('pdfTo.converting', {
              page: progress?.page ?? 0,
              total: progress?.total ?? 0,
            })}
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          size="md"
          loading={busy}
          disabled={!file || busy}
          onClick={run}
        >
          {t('pdfTo.convert')}
        </Button>

        {result && (
          <>
            <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {result.fileName} · {formatBytes(result.blob.size)} ·{' '}
              {t('pdfTo.pages', { count: result.pages })}
            </span>
            <Button variant="secondary" size="md" onClick={save}>
              {t('pdfTo.save')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
