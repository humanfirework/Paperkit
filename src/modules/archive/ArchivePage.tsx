import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { open, save } from '../../lib/dialog';
import { FolderOpen, FileDown } from 'lucide-react';
import ConverterLayout from '../_shared/ConverterLayout';
import { useConversion } from '../_shared/useConversion';
import { useTauriFileDrop, basename } from '../_shared/useTauriFileDrop';
import { resolveOutputDir, useOutputDir } from '../_shared/outputDir';
import { PasswordInput, ErrorCard, SegmentedControl } from '../../components/ui';
import type { FileItem } from '../_shared/types';

// src/modules/archive/ArchivePage.tsx
// Stage 3.9 + Task 6.* — Archive compress / extract. Compress mode supports
// ZIP (AES-256 via pyzipper when a password is set), 7z, and TAR (no
// password). Extract mode auto-detects the archive type and applies an
// optional password. Wrong-password errors from the Rust backend
// (`PASSWORD_WRONG`) are surfaced as a friendly retryable error card.

type Mode = 'compress' | 'extract';
type ArchiveFormat = 'zip' | '7z' | 'tar';

const COMPRESS_EXTS = ['zip', '7z', 'tar'];
const EXTRACT_EXTS = ['zip', '7z', 'tar', 'gz', 'bz2', 'xz'];

const FORMAT_EXT: Record<ArchiveFormat, string> = {
  zip: 'zip',
  '7z': '7z',
  tar: 'tar',
};

const fileToItem = (file: File, t: (key: string, opts?: Record<string, unknown>) => string): FileItem => {
  const path = (file as File & { path?: string }).path ?? '';
  return {
    id: `${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    path,
    size: file.size,
    status: 'pending',
    error: path ? undefined : t('common.pathMissingButton', { button: t('common.selectFiles') }),
  };
};

const pathToItem = (path: string): FileItem => ({
  id: path,
  name: basename(path),
  path,
  size: 0,
  status: 'pending',
});

export default function ArchivePage() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('compress');
  const [files, setFiles] = useState<FileItem[]>([]);
  const [format, setFormat] = useState<ArchiveFormat>('zip');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [outputFile, setOutputFile] = useState('');
  const [outputDir, setOutputDir] = useOutputDir('archive');
  const [passwordError, setPasswordError] = useState(false);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  const { progress, isRunning, run, reset } = useConversion();

  const switchMode = useCallback((next: Mode) => {
    setMode(next);
    setFiles([]);
    setPassword('');
    setConfirmPassword('');
    setOutputFile('');
    setPasswordError(false);
  }, []);

  const acceptedExts = mode === 'compress' ? COMPRESS_EXTS : EXTRACT_EXTS;

  const addPaths = useCallback(
    (paths: string[]) => {
      const items = paths
        .filter((p) => {
          const ext = p.split('.').pop()?.toLowerCase() ?? '';
          return acceptedExts.includes(ext);
        })
        .map(pathToItem);
      if (items.length > 0) setFiles((prev) => [...prev, ...items]);
    },
    [acceptedExts],
  );

  const addFiles = useCallback(
    (dropped: File[]) => {
      const items = dropped
        .filter((f) => {
          const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
          return acceptedExts.includes(ext);
        })
        .map((f) => fileToItem(f, t));
      if (items.length > 0) setFiles((prev) => [...prev, ...items]);
    },
    [acceptedExts, t],
  );

  useTauriFileDrop({ onPaths: addPaths });

  const handleRemove = useCallback((id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const handleReorder = useCallback((from: number, to: number) => {
    setFiles((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const pickFiles = useCallback(async () => {
    try {
      const selected = await open({
        multiple: mode === 'compress',
        filters: [{ name: t('fileFilters.archive'), extensions: acceptedExts }],
      });
      if (!selected) return;
      addPaths(Array.isArray(selected) ? selected : [selected]);
    } catch {
      // Silent.
    }
  }, [mode, acceptedExts, addPaths, t]);

  const pickOutputFile = useCallback(async () => {
    try {
      const ext = FORMAT_EXT[format];
      const path = await save({
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
      });
      if (typeof path === 'string') setOutputFile(path);
    } catch {
      // Silent.
    }
  }, [format]);

  const pickOutputDir = useCallback(async () => {
    try {
      const dir = await open({ directory: true });
      if (typeof dir === 'string') setOutputDir(dir);
    } catch {
      // Silent.
    }
  }, []);

  const passwordSupported = mode === 'compress' ? format !== 'tar' : true;

  // Mismatch only applies in compress mode (where confirm is shown).
  const passwordMismatch =
    mode === 'compress' &&
    passwordSupported &&
    password.length > 0 &&
    confirmPassword.length > 0 &&
    password !== confirmPassword;

  const startDisabled = useMemo(() => {
    if (isRunning) return true;
    if (files.length === 0) return true;
    if (mode === 'compress') {
      if (!outputFile) return true;
      // Block compress when passwords don't match.
      if (passwordMismatch) return true;
    } else {
      // extract: single archive; empty output dir falls back to the archive's
      // own directory (resolveOutputDir in onStart).
      if (files.length !== 1) return true;
    }
    return false;
  }, [isRunning, files.length, mode, outputFile, passwordMismatch]);

  const onStart = useCallback(async () => {
    if (startDisabled) return;
    const paths = files.map((f) => f.path);

    if (mode === 'compress') {
      const pwd = passwordSupported && password ? password : undefined;
      let result;
      if (format === 'zip') {
        result = await run({ method: 'archive.create_zip', params: { files: paths, output: outputFile, password: pwd } });
      } else if (format === '7z') {
        result = await run({ method: 'archive.create_7z', params: { files: paths, output: outputFile, password: pwd } });
      } else {
        result = await run({ method: 'archive.create_tar', params: { files: paths, output: outputFile } });
      }
      // Compress rarely surfaces PASSWORD_WRONG, but stay defensive.
      if (result && !result.ok && result.error && result.error.includes('PASSWORD_WRONG')) {
        setPasswordError(true);
        reset();
        return;
      }
    } else {
      const pwd = password || undefined;
      const targetDir = resolveOutputDir(outputDir, files);
      const result = await run({
        method: 'archive.extract',
        params: { path: paths[0], output_dir: targetDir, password: pwd },
      });
      if (result && !result.ok && result.error && result.error.includes('PASSWORD_WRONG')) {
        setPasswordError(true);
        reset();
        return;
      }
    }

    setFiles((prev) => prev.map((f) => ({ ...f, status: 'done' })));
  }, [startDisabled, files, mode, format, passwordSupported, password, outputFile, outputDir, run, reset]);

  const onRetryPassword = useCallback(() => {
    setPassword('');
    setConfirmPassword('');
    setPasswordError(false);
    // Focus the password input so the user can immediately retype.
    requestAnimationFrame(() => passwordInputRef.current?.focus());
  }, []);

  const onDismissPasswordError = useCallback(() => {
    setPasswordError(false);
  }, []);

  const settingsPanel = (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
          {t('modules.archive.mode')}
        </p>
        <SegmentedControl
          fullWidth
          group="archive-mode"
          options={[
            { value: 'compress' as Mode, label: t('archive.compress') },
            { value: 'extract' as Mode, label: t('archive.extract') },
          ]}
          value={mode}
          onChange={(v) => switchMode(v)}
        />
      </div>

      {mode === 'compress' && (
        <div>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
            {t('common.outputFormat')}
          </p>
          <SegmentedControl
            fullWidth
            group="archive-format"
            options={[
              { value: 'zip' as ArchiveFormat, label: 'ZIP' },
              { value: '7z' as ArchiveFormat, label: '7Z' },
              { value: 'tar' as ArchiveFormat, label: 'TAR' },
            ]}
            value={format}
            onChange={(v) => setFormat(v)}
          />
        </div>
      )}

      <div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
          {t('archive.password')}
          {mode === 'compress' && !passwordSupported ? t('modules.archive.tarNoPassword') : ''}
        </p>
        <PasswordInput
          ref={passwordInputRef}
          value={password}
          onChange={setPassword}
          showStrength={mode === 'compress' && passwordSupported}
          showConfirm={mode === 'compress' && passwordSupported}
          confirmPassword={confirmPassword}
          onConfirmChange={setConfirmPassword}
          disabled={!passwordSupported}
          placeholder={passwordSupported ? (mode === 'compress' ? t('modules.archive.passwordEmpty') : t('archive.enterPassword')) : t('modules.archive.passwordUnsupported')}
        />
        {mode === 'compress' && passwordSupported && password && (
          <p className="mt-1 text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
            {format === 'zip' ? t('archive.passwordHint') : t('modules.archive.sevenZipHint')}
          </p>
        )}
      </div>

      {/* Wrong-password / corrupted-file retryable error card. */}
      {passwordError && (
        <ErrorCard
          message={t('archive.passwordWrong')}
          onRetry={onRetryPassword}
          onDismiss={onDismissPasswordError}
        />
      )}

      {mode === 'compress' ? (
        <div>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
            {t('common.outputFile')}
          </p>
          <button
            type="button"
            onClick={pickOutputFile}
            className="flex w-full items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px] transition-colors duration-150"
            style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
          >
            <FileDown size={14} color="var(--color-accent)" />
            <span className="truncate">{outputFile || t('common.selectOutputFile')}</span>
          </button>
        </div>
      ) : (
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
      )}

      {mode === 'extract' && (
        <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
          {t('modules.archive.singleOnly', { count: files.length })}
        </p>
      )}
    </div>
  );

  const pickerSlot = (
    <button
      type="button"
      onClick={pickFiles}
      className="flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] font-medium transition-colors duration-150"
      style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
    >
      <FolderOpen size={13} color="var(--color-accent)" />
      {mode === 'compress' ? t('common.selectFiles') : t('modules.archive.selectArchive')}
    </button>
  );

  return (
    <ConverterLayout
      title={mode === 'compress' ? t('modules.archive.titleCompress') : t('modules.archive.titleExtract')}
      description={t('modules.archive.pageDesc')}
      accept={mode === 'compress' ? '.zip,.7z,.tar' : '.zip,.7z,.tar,.gz,.bz2,.xz'}
      onFiles={addFiles}
      files={files}
      onRemove={handleRemove}
      onReorder={mode === 'compress' ? handleReorder : undefined}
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
      onProgressReset={reset}
      pickerSlot={pickerSlot}
    />
  );
}
