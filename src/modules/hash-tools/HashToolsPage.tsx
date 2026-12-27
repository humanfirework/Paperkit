import { useCallback, useEffect, useRef, useState } from 'react';
import { Hash } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '../../components/ui';
import {
  CopyButton,
  Field,
  ToolCard,
  ToolPage,
  fieldCls,
  fieldStyle,
  monoCls,
  useLang,
} from '../_shared/ToolPage';
import { md5Bytes, shaDigest } from '../../lib/devTools';

interface HashRow {
  name: string;
  value: string;
}

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

export default function HashToolsPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [mode, setMode] = useState<'text' | 'file'>('text');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<HashRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [expected, setExpected] = useState('');
  const seq = useRef(0);

  const compute = useCallback(async (bytes: Uint8Array) => {
    const id = ++seq.current;
    setBusy(true);
    setError('');
    try {
      const md5 = md5Bytes(bytes);
      const [sha1, sha256, sha512] = await Promise.all([
        shaDigest('SHA-1', bytes),
        shaDigest('SHA-256', bytes),
        shaDigest('SHA-512', bytes),
      ]);
      if (id !== seq.current) return;
      setRows([
        { name: 'MD5', value: md5 },
        { name: 'SHA-1', value: sha1 },
        { name: 'SHA-256', value: sha256 },
        { name: 'SHA-512', value: sha512 },
      ]);
    } catch (err) {
      if (id !== seq.current) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }, []);

  // Debounced hashing for the text tab.
  useEffect(() => {
    if (mode !== 'text') return;
    const timer = window.setTimeout(() => {
      if (!text) {
        seq.current += 1;
        setRows([]);
        setBusy(false);
        return;
      }
      void compute(new TextEncoder().encode(text));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [text, mode, compute]);

  const onFile = async (file: File | null) => {
    if (!file) return;
    setFileName(file.name);
    setFileSize(file.size);
    const bytes = new Uint8Array(await file.arrayBuffer());
    await compute(bytes);
  };

  const normalizedExpected = expected.trim().toLowerCase();
  const matched = normalizedExpected
    ? rows.filter((r) => r.value.toLowerCase() === normalizedExpected)
    : [];

  return (
    <ToolPage
      title={t('modules.hash-tools.title', '哈希计算')}
      description={t('modules.hash-tools.pageDesc', '计算文本或文件的哈希摘要，支持与期望值比对。全部在本地完成。')}
      icon={<Hash size={20} color="var(--color-accent)" />}
    >
      <ToolCard>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            group="hash-mode"
            options={[
              { value: 'text', label: L('文本', 'Text') },
              { value: 'file', label: L('文件', 'File') },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v as 'text' | 'file');
              setRows([]);
              setError('');
              setExpected('');
            }}
          />
          {mode === 'text' ? (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder={L('输入要计算哈希的文本…', 'Type text to hash…')}
              className={`${fieldCls} min-h-[96px] flex-1 resize-y`}
              style={fieldStyle}
            />
          ) : (
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <label
                className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[12px] transition-colors hover:bg-[var(--color-surface-2)]"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text)' }}
              >
                <Hash size={14} />
                {L('选择文件', 'Choose file')}
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {fileName ? (
                <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
                  {fileName} · {formatSize(fileSize)}
                </span>
              ) : (
                <span className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {L('支持任意类型文件，读取后仅在本机内存中计算', 'Any file type — hashed locally in memory')}
                </span>
              )}
            </div>
          )}
        </div>
      </ToolCard>

      <ToolCard
        title={L('计算结果', 'Digest')}
        right={
          busy ? (
            <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('计算中…', 'Hashing…')}
            </span>
          ) : undefined
        }
      >
        {error ? (
          <p className="text-[12px]" style={{ color: 'var(--color-error)' }}>
            {error}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
            {L('输入文本或选择文件后自动计算', 'Enter text or pick a file to compute hashes')}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {rows.map((row) => {
              const isMatch = matched.some((m) => m.name === row.name);
              return (
                <div
                  key={row.name}
                  className="flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2"
                  style={{ backgroundColor: 'var(--color-surface-2)' }}
                >
                  <span
                    className="w-16 shrink-0 text-[11px] font-semibold"
                    style={{ color: isMatch ? 'var(--color-success)' : 'var(--color-text-subtle)' }}
                  >
                    {row.name}
                  </span>
                  <span className={`${monoCls} min-w-0 flex-1 break-all`} style={{ color: 'var(--color-text)' }}>
                    {row.value}
                  </span>
                  <CopyButton text={row.value} label={L('复制', 'Copy')} />
                </div>
              );
            })}
          </div>
        )}
      </ToolCard>

      <ToolCard title={L('哈希比对', 'Compare with expected hash')}>
        <Field label={L('粘贴期望的哈希值（任意大小写）', 'Paste an expected hash (case-insensitive)')}>
          <input
            className={`${fieldCls} ${monoCls}`}
            style={fieldStyle}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            placeholder={L('例如下载页给出的 SHA-256 校验值…', 'e.g. SHA-256 checksum from a download page…')}
            spellCheck={false}
          />
        </Field>
        {normalizedExpected ? (
          <p
            className="mt-2 text-[12px] font-medium"
            style={{ color: matched.length > 0 ? 'var(--color-success)' : 'var(--color-error)' }}
          >
            {matched.length > 0
              ? L(`匹配：与 ${matched.map((m) => m.name).join(' / ')} 一致 ✓`, `Match: equals ${matched.map((m) => m.name).join(' / ')} ✓`)
              : L('不匹配：没有任何算法结果与期望值一致', 'No match against MD5 / SHA-1 / SHA-256 / SHA-512')}
          </p>
        ) : null}
      </ToolCard>
    </ToolPage>
  );
}