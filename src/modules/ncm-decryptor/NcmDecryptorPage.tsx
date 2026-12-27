import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { open } from '../../lib/dialog';
import { FolderOpen, Music, Play } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import { useConversion } from '../_shared/useConversion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';
import { resolveOutputDir, useOutputDir } from '../_shared/outputDir';
import type { FileItem } from '../_shared/types';

// src/modules/ncm-decryptor/NcmDecryptorPage.tsx
// Stage 3.6 — Decrypt .ncm (NetEase Cloud Music encrypted) files to MP3/FLAC.
// Delegates decryption to the Rust `convert_ncm` Tauri command (Task 0.8).
// The `useConversion` hook dispatches `convert.ncm` → `convert_ncm` and
// unwraps the first `NcmResult` from the batch return. The optional 试听
// button wires into the player module (3.10) via a dynamic import so this
// module compiles even before the player exists.

type OutputFormat = 'mp3' | 'flac';

/** Matches `converters::ncm::NcmResult` from the Rust backend. */
interface NcmResult {
  input: string;
  output: string;
  format: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  has_cover: boolean;
}

const fileToItem = (file: File, pathMissingError: string): FileItem => {
  const path = (file as File & { path?: string }).path ?? '';
  return {
    id: `${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    path,
    size: file.size,
    status: 'pending',
    error: path ? undefined : pathMissingError,
  };
};

const pathToItem = (path: string): FileItem => ({
  id: path,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
});

const tryAddToPlayer = async (path: string): Promise<void> => {
  try {
    // Player module ships in stage 3.10. Dynamic import keeps this optional.
    // loadFromConverted fetches metadata (title/artist/cover) via the Rust
    // sidecar and tags the track source as 'converted'.
    const { usePlayer, loadFromConverted } = await import('../../player');
    const [track] = await loadFromConverted([path]);
    if (track) usePlayer.getState().addTrack(track);
  } catch {
    // Player not yet available — silent no-op.
  }
};

export default function NcmDecryptorPage() {
  const { t } = useTranslation();
  const [files, setFiles] = useState<FileItem[]>([]);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('mp3');
  const [outputDir, setOutputDir] = useOutputDir('ncm-decryptor');
  const [results, setResults] = useState<{ path: string; ok: boolean; error?: string }[]>([]);

  const { progress, isRunning, run } = useConversion();

  const addPaths = useCallback((paths: string[]) => {
    const items = paths
      .filter((p) => p.toLowerCase().endsWith('.ncm'))
      .map(pathToItem);
    if (items.length > 0) {
      setFiles((prev) => [...prev, ...items]);
    }
  }, []);

  const addFiles = useCallback((dropped: File[]) => {
    const items = dropped
      .filter((f) => f.name.toLowerCase().endsWith('.ncm'))
      .map((f) => fileToItem(f, t('common.pathMissingButton', { button: t('common.selectNcm') })));
    if (items.length > 0) {
      setFiles((prev) => [...prev, ...items]);
    }
  }, [t]);

  // Tauri production drag/drop — receives absolute paths.
  useTauriFileDrop({ onPaths: addPaths });

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const pickNcmFiles = useCallback(async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: t('fileFilters.ncm'), extensions: ['ncm'] }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      addPaths(paths);
    } catch {
      // Dialog unavailable (browser dev) — silent.
    }
  }, [addPaths, t]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({ directory: true });
      if (typeof dir === 'string') setOutputDir(dir);
    } catch {
      // Silent.
    }
  }, []);

  const onStart = useCallback(async () => {
    const targetDir = resolveOutputDir(outputDir, files);
    if (files.length === 0 || !targetDir) return;
    setResults([]);

    const collected: { path: string; ok: boolean; error?: string }[] = [];

    for (const file of files) {
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? { ...f, status: 'processing' } : f)),
      );
      const res = await run({
        method: 'convert.ncm',
        params: {
          ncm_path: file.path,
          output_dir: targetDir,
          output_format: outputFormat,
        },
      });
      const result = res.result as NcmResult | undefined;
      const ok = res.ok && !!result?.output;
      const outPath = result?.output ?? '';
      collected.push({ path: outPath, ok, error: res.error });
      setFiles((prev) =>
        prev.map((f) =>
          f.id === file.id
            ? { ...f, status: ok ? 'done' : 'error', error: ok ? undefined : res.error }
            : f,
        ),
      );
    }

    setResults(collected.filter((r) => r.ok && r.path));
  }, [files, outputDir, outputFormat, run]);

  const startDisabled = files.length === 0 || isRunning;
  const successCount = useMemo(() => results.length, [results]);

  const settingsPanel = (
    <div className="flex flex-col gap-4">
      <div>
        <p
          className="mb-2 text-[12px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--color-text-muted)' }}
        >
          输出格式
        </p>
        <div className="flex flex-col gap-1.5">
          {(['mp3', 'flac'] as OutputFormat[]).map((fmt) => (
            <label
              key={fmt}
              className="flex cursor-pointer items-center gap-2 text-[13px]"
              style={{ color: 'var(--color-text)' }}
            >
              <input
                type="radio"
                name="ncm-output-format"
                value={fmt}
                checked={outputFormat === fmt}
                onChange={() => setOutputFormat(fmt)}
                className="accent-[var(--color-accent)]"
              />
              <span className="uppercase">{fmt}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <p
          className="mb-2 text-[12px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--color-text-muted)' }}
        >
          输出目录
        </p>
        <button
          type="button"
          onClick={pickOutputDir}
          className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px] transition-colors duration-150"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
          }}
        >
          <FolderOpen size={14} color="var(--color-accent)" />
          <span className="truncate">
            {outputDir || t('common.selectDirSameSource')}
          </span>
        </button>
      </div>

      {successCount > 0 && (
        <div
          className="rounded-[var(--radius-md)] border p-2.5"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
          }}
        >
          <p
            className="mb-1.5 text-[12px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            解密完成 · {successCount} 个文件
          </p>
          <ul className="flex flex-col gap-1">
            {results.map((r, i) => (
              <li
                key={`${r.path}-${i}`}
                className="flex items-center gap-2 text-[11px]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <Music size={12} color="var(--color-success)" />
                <span className="truncate">{basename(r.path)}</span>
                <button
                  type="button"
                  onClick={() => void tryAddToPlayer(r.path)}
                  className="ml-auto flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 transition-colors duration-150"
                  style={{ color: 'var(--color-accent)' }}
                  title={t('modules.ncm-decryptor.listen')}
                >
                  <Play size={11} />
                  试听
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  const pickerSlot = (
    <button
      type="button"
      onClick={pickNcmFiles}
      className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] font-medium transition-colors duration-150"
      style={{
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface-2)',
        color: 'var(--color-text)',
      }}
    >
      <FolderOpen size={13} color="var(--color-accent)" />
      选择 NCM 文件
    </button>
  );

  return (
    <ConverterLayout
      title={t('modules.ncm-decryptor.title')}
      description={t('modules.ncm-decryptor.pageDesc')}
      accept=".ncm"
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
