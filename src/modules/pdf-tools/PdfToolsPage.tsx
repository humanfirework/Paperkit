import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderOpen } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import { SegmentedControl, toast } from '../../components/ui';
import { saveBlob } from '../../lib/saveBlob';
import type { FileItem } from '../_shared/types';
import {
  compressPdf,
  extractPages,
  imagesToPdf,
  mergePdfs,
  parsePageRanges,
  pdfBlob,
} from './pdfOps';

// src/modules/pdf-tools/PdfToolsPage.tsx
// PDF toolkit that runs entirely in the webview (pdf-lib): merge, extract
// page ranges, compress and images→PDF. No sidecar, no native dialog — the
// old page depended on Tauri's save/open pickers for its output path, which
// left Start permanently disabled in the browser preview and ignored the
// page-range input. Files are now read from <input type="file"> / drag-drop
// and written through saveBlob (native dialog on desktop, download in the
// browser).

type Tab = 'merge' | 'split' | 'compress' | 'images_to_pdf';

const TAB_LABEL_KEY: Record<Tab, string> = {
  merge: 'pdf.merge',
  split: 'pdf.split',
  compress: 'pdf.compress',
  images_to_pdf: 'pdf.imagesToPdf',
};

const TAB_HINT_KEY: Record<Tab, string> = {
  merge: 'modules.pdf-tools.mergeHint',
  split: 'modules.pdf-tools.splitHint',
  compress: 'modules.pdf-tools.compressHint',
  images_to_pdf: 'modules.pdf-tools.imagesHint',
};

const TABS: { id: Tab; labelKey: string }[] = [
  { id: 'merge', labelKey: 'pdf.merge' },
  { id: 'split', labelKey: 'pdf.split' },
  { id: 'compress', labelKey: 'pdf.compress' },
  { id: 'images_to_pdf', labelKey: 'pdf.imagesToPdf' },
];

const TAB_ACCEPT: Record<Tab, string> = {
  merge: '.pdf',
  split: '.pdf',
  compress: '.pdf',
  images_to_pdf: '.jpg,.jpeg,.png',
};

const TAB_EXT: Record<Tab, string[]> = {
  merge: ['pdf'],
  split: ['pdf'],
  compress: ['pdf'],
  images_to_pdf: ['jpg', 'jpeg', 'png'],
};

const uid = (): string => Math.random().toString(36).slice(2, 10);

const fileToItem = (file: File): FileItem => ({
  id: `${file.name}-${file.size}-${file.lastModified}-${uid()}`,
  name: file.name,
  path: '',
  size: file.size,
  status: 'pending',
  file,
});

export default function PdfToolsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('merge');
  const [files, setFiles] = useState<FileItem[]>([]);
  const [rangesText, setRangesText] = useState('1-3');
  const [status, setStatus] = useState<
    'idle' | 'running' | 'done' | 'error'
  >('idle');
  const [message, setMessage] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const switchTab = useCallback((next: Tab) => {
    setTab(next);
    setFiles([]);
    setStatus('idle');
    setMessage(undefined);
  }, []);

  const addFiles = useCallback(
    (picked: File[]) => {
      const exts = TAB_EXT[tab];
      const items = picked
        .filter((file) => {
          const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
          return exts.includes(ext);
        })
        .map(fileToItem);
      if (items.length > 0) {
        setFiles((prev) => [...prev, ...items]);
        setStatus('idle');
        setMessage(undefined);
      }
    },
    [tab],
  );

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((file) => file.id !== id));
  }, []);

  const handleReorder = useCallback((from: number, to: number) => {
    setFiles((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const ranges = useMemo(() => parsePageRanges(rangesText), [rangesText]);
  const running = status === 'running';

  const startDisabled = useMemo(() => {
    if (running || files.length === 0) return true;
    if (tab === 'split') return files.length !== 1 || ranges === null;
    if (tab === 'compress') return files.length !== 1;
    return false;
  }, [running, files.length, tab, ranges]);

  const onStart = useCallback(async () => {
    if (startDisabled) return;
    const sources = files
      .map((item) => item.file)
      .filter((file): file is File => Boolean(file));
    if (sources.length === 0) {
      toast.error(t('modules.pdf-tools.noFile'));
      return;
    }

    setStatus('running');
    setMessage(t('modules.pdf-tools.processing'));
    setFiles((prev) =>
      prev.map((item) => ({ ...item, status: 'processing', error: undefined })),
    );

    try {
      let bytes: Uint8Array;
      let name = 'output.pdf';
      if (tab === 'merge') {
        bytes = await mergePdfs(sources);
        name = 'merged.pdf';
      } else if (tab === 'split') {
        if (!ranges) throw new Error(t('modules.pdf-tools.rangesInvalid'));
        bytes = await extractPages(sources[0], ranges);
        name = `${sources[0].name.replace(/\.pdf$/i, '')}-pages.pdf`;
      } else if (tab === 'compress') {
        bytes = await compressPdf(sources[0]);
        name = `${sources[0].name.replace(/\.pdf$/i, '')}-compressed.pdf`;
      } else {
        bytes = await imagesToPdf(sources);
        name = 'images.pdf';
      }

      const saved = await saveBlob(pdfBlob(bytes), name);
      if (!saved) {
        setStatus('idle');
        setMessage(undefined);
        setFiles((prev) =>
          prev.map((item) => ({ ...item, status: 'pending' })),
        );
        return;
      }
      setStatus('done');
      setMessage(t('modules.pdf-tools.done'));
      setFiles((prev) => prev.map((item) => ({ ...item, status: 'done' })));
      toast.success(t('modules.pdf-tools.done'));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setStatus('error');
      setMessage(detail);
      setFiles((prev) =>
        prev.map((item) => ({
          ...item,
          status: 'error',
          error: detail,
        })),
      );
      toast.error(t('modules.pdf-tools.failed', { error: detail }), 7000);
    }
  }, [startDisabled, files, tab, ranges, t]);

  const resetProgress = useCallback(() => {
    setStatus('idle');
    setMessage(undefined);
    setFiles((prev) =>
      prev.map((item) => ({
        ...item,
        status: 'pending',
        error: undefined,
      })),
    );
  }, []);

  const settingsPanel = (
    <div className="flex flex-col gap-4">
      <div>
        <p
          className="mb-2 text-[12px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('modules.pdf-tools.subFeature')}
        </p>
        <SegmentedControl
          fullWidth
          group="pdf-tools-tab"
          options={TABS.map((option) => ({
            value: option.id,
            label: t(option.labelKey),
          }))}
          value={tab}
          onChange={(value) => switchTab(value as Tab)}
          style={{ flexWrap: 'wrap' }}
        />
      </div>

      {tab === 'split' && (
        <div>
          <p
            className="mb-2 text-[12px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {t('modules.pdf-tools.pageRanges')}
          </p>
          <input
            type="text"
            value={rangesText}
            onChange={(e) => setRangesText(e.target.value)}
            placeholder={t('modules.pdf-tools.rangesPlaceholder')}
            className="w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px]"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface-2)',
              color: 'var(--color-text)',
            }}
          />
          <p
            className="mt-1 text-[10px]"
            style={{
              color:
                ranges === null
                  ? 'var(--color-error)'
                  : 'var(--color-text-subtle)',
            }}
          >
            {ranges === null
              ? t('modules.pdf-tools.rangesInvalid')
              : t('modules.pdf-tools.rangesValid')}
          </p>
        </div>
      )}

      <p
        className="text-[11px] leading-relaxed"
        style={{ color: 'var(--color-text-muted)' }}
      >
        {t(TAB_HINT_KEY[tab])}
      </p>

      {(tab === 'compress' || tab === 'split') && files.length > 1 && (
        <p className="text-[11px]" style={{ color: 'var(--color-warning, #b7791f)' }}>
          {t('modules.pdf-tools.singleOnly', { count: files.length })}
        </p>
      )}

      <p
        className="border-t pt-3 text-[10px] leading-relaxed"
        style={{
          borderColor: 'var(--color-border-subtle)',
          color: 'var(--color-text-subtle)',
        }}
      >
        {t('modules.pdf-tools.local')}
      </p>
    </div>
  );

  const pickerSlot = (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] font-medium transition-colors duration-150"
        style={{
          borderColor: 'var(--color-border)',
          backgroundColor: 'var(--color-surface-2)',
          color: 'var(--color-text)',
        }}
      >
        <FolderOpen size={13} color="var(--color-accent)" />
        {t('common.selectFiles')}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={TAB_ACCEPT[tab]}
        multiple
        className="hidden"
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
    </>
  );

  return (
    <ConverterLayout
      title={t('modules.pdf-tools.titleWithLabel', {
        label: t(TAB_LABEL_KEY[tab]),
      })}
      description={t('modules.pdf-tools.pageDesc')}
      accept={TAB_ACCEPT[tab]}
      onFiles={addFiles}
      files={files}
      onRemove={handleRemove}
      onReorder={
        tab === 'merge' || tab === 'images_to_pdf' ? handleReorder : undefined
      }
      settingsPanel={settingsPanel}
      onStart={() => void onStart()}
      onStartDisabled={startDisabled}
      progress={{
        current: status === 'done' ? files.length : 0,
        total: files.length,
        fileName: files[0]?.name,
        status,
        message,
      }}
      onProgressReset={resetProgress}
      pickerSlot={pickerSlot}
    />
  );
}
