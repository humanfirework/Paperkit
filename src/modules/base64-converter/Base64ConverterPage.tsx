import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Braces, Download, UploadCloud } from 'lucide-react';
import { Button, SegmentedControl, toast } from '../../components/ui';
import { saveBlob } from '../../lib/saveBlob';
import {
  CopyButton,
  ToolCard,
  ToggleChip,
  ToolPage,
  fieldCls,
  fieldStyle,
  monoCls,
  useLang,
} from '../_shared/ToolPage';

// src/modules/base64-converter/Base64ConverterPage.tsx
// Full Base64 studio (inspired by base64.sh):
//   • Text ⇄ Base64 with UTF-8, URL-safe and padding control
//   • Any file → Base64 / Data URL with inline image/audio preview
//   • Base64 / Data URL → restored file preview & download

type Mode = 'text' | 'file' | 'decode';

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/mp4': 'm4a',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
  'application/json': 'json',
  'text/plain': 'txt',
  'text/html': 'html',
  'application/zip': 'zip',
};

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(input: string): Uint8Array {
  let raw = input.trim().replace(/\s+/g, '');
  // Accept a full data: URL.
  const comma = raw.indexOf(',');
  if (raw.startsWith('data:') && comma > 0) raw = raw.slice(comma + 1);
  raw = raw.replace(/-/g, '+').replace(/_/g, '/');
  const pad = raw.length % 4 === 0 ? '' : '='.repeat(4 - (raw.length % 4));
  const bin = atob(raw + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function detectMime(text: string): string {
  const m = /^data:([^;,]+)/i.exec(text.trim());
  if (m) return m[1].toLowerCase();
  if (text.trim().startsWith('JVBERi')) return 'application/pdf';
  if (text.trim().startsWith('iVBOR')) return 'image/png';
  if (text.trim().startsWith('/9j/')) return 'image/jpeg';
  if (text.trim().startsWith('R0lGOD')) return 'image/gif';
  if (text.trim().startsWith('UklGR')) return 'image/webp';
  return 'application/octet-stream';
}

export default function Base64ConverterPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [mode, setMode] = useState<Mode>('text');

  // --- Text mode ---
  const [textDir, setTextDir] = useState<'encode' | 'decode'>('encode');
  const [textInput, setTextInput] = useState('');
  const [urlSafe, setUrlSafe] = useState(false);
  const [noPad, setNoPad] = useState(false);
  const textResult = useMemo(() => {
    if (!textInput) return { ok: true as const, output: '' };
    try {
      if (textDir === 'encode') {
        let out = bytesToBase64(new TextEncoder().encode(textInput));
        if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_');
        if (noPad) out = out.replace(/=+$/, '');
        return { ok: true as const, output: out };
      }
      let raw = textInput.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      if (noPad) raw = raw.replace(/=+$/, '');
      const bytes = base64ToBytes(raw);
      return { ok: true as const, output: new TextDecoder('utf-8', { fatal: false }).decode(bytes) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [textInput, textDir, urlSafe, noPad]);

  // --- File mode ---
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [fileMime, setFileMime] = useState('');
  const [fileDataUrl, setFileDataUrl] = useState('');
  const [fileRaw, setFileRaw] = useState('');
  const [asDataUrl, setAsDataUrl] = useState(true);

  const onFile = useCallback(async (file: File | null) => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const raw = bytesToBase64(bytes);
      const mime = file.type || 'application/octet-stream';
      setFileName(file.name);
      setFileSize(file.size);
      setFileMime(mime);
      setFileRaw(raw);
      setFileDataUrl(`data:${mime};base64,${raw}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // --- Decode mode ---
  const [decodeInput, setDecodeInput] = useState('');
  const decoded = useMemo(() => {
    if (!decodeInput.trim()) return null;
    try {
      const bytes = base64ToBytes(decodeInput);
      const mime = detectMime(decodeInput);
      const blob = new Blob([bytes], { type: mime });
      const isText = mime.startsWith('text/') || mime === 'application/json';
      const textPreview = isText ? new TextDecoder().decode(bytes).slice(0, 20000) : '';
      return { ok: true as const, bytes, mime, blob, textPreview };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [decodeInput]);

  // Object URL is created and revoked in an effect so pasting large Base64
  // repeatedly never leaks blob memory.
  const [decodedUrl, setDecodedUrl] = useState('');
  useEffect(() => {
    if (!decoded?.ok) {
      setDecodedUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(decoded.blob);
    setDecodedUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [decoded]);

  const fileOutput = asDataUrl ? fileDataUrl : fileRaw;

  const saveDecoded = async () => {
    if (!decoded?.ok) return;
    const ext = MIME_EXT[decoded.mime] ?? 'bin';
    await saveBlob(decoded.blob, `decoded.${ext}`);
  };

  const swapDecodedToText = () => {
    if (decoded?.ok && (decoded.mime.startsWith('text/') || decoded.mime === 'application/json')) {
      setTextDir('encode');
      setTextInput(decoded.textPreview);
      setMode('text');
    }
  };

  return (
    <ToolPage
      title={t('modules.base64-converter.title', 'Base64 工作室')}
      description={t('modules.base64-converter.pageDesc', '文本 / 文件 Base64 编解码，支持 URL-Safe、去除填充、图片与音频预览。全部本地完成。')}
      icon={<Braces size={20} color="var(--color-accent)" />}
    >
      <SegmentedControl
        group="b64-studio"
        options={[
          { value: 'text', label: L('文本编解码', 'Text') },
          { value: 'file', label: L('文件 → Base64', 'File → Base64') },
          { value: 'decode', label: L('Base64 → 还原', 'Base64 → File') },
        ]}
        value={mode}
        onChange={(v) => setMode(v as Mode)}
      />

      {mode === 'text' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              group="b64-dir"
              options={[
                { value: 'encode', label: L('编码 →', 'Encode →') },
                { value: 'decode', label: '← ' + L('解码', 'Decode') },
              ]}
              value={textDir}
              onChange={(v) => {
                const next = v as 'encode' | 'decode';
                if (textResult.ok && textResult.output) setTextInput(textResult.output);
                setTextDir(next);
              }}
            />
            <ToggleChip active={urlSafe} onClick={() => setUrlSafe((v) => !v)}>
              URL-Safe (-_)
            </ToggleChip>
            <ToggleChip active={noPad} onClick={() => setNoPad((v) => !v)}>
              {L('去除 = 填充', 'No padding')}
            </ToggleChip>
            <button
              type="button"
              onClick={() => {
                if (textResult.ok) setTextInput(textResult.output);
              }}
              title={L('把结果放回输入框', 'Use output as input')}
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border transition-colors hover:bg-[var(--color-surface-2)]"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              <ArrowLeftRight size={13} />
            </button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ToolCard title={L('输入（文本 / Base64）', 'Input')}>
              <textarea
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                rows={9}
                placeholder={textDir === 'encode' ? L('输入要编码的文本（支持中文与 emoji）', 'Text to encode (UTF-8)') : 'SGVsbG8gV29ybGQ='}
                className={`${fieldCls} ${monoCls} min-h-[220px] resize-y`}
                style={fieldStyle}
                spellCheck={false}
              />
            </ToolCard>
            <ToolCard
              title={L('输出', 'Output')}
              right={<CopyButton text={textResult.ok ? textResult.output : ''} label={L('复制', 'Copy')} />}
            >
              {textResult.ok ? (
                <textarea
                  readOnly
                  value={textResult.output}
                  rows={9}
                  onFocus={(e) => e.currentTarget.select()}
                  className={`${fieldCls} ${monoCls} min-h-[220px] resize-y`}
                  style={fieldStyle}
                />
              ) : (
                <p className="text-[12px]" style={{ color: 'var(--color-error)' }}>
                  {L('解码失败：输入不是有效的 Base64 文本', 'Decode failed: not valid Base64 text')} ({textResult.error})
                </p>
              )}
              <p className="mt-2 text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                {textResult.ok ? `${L('字符数', 'Chars')}: ${textResult.output.length}` : ''}
              </p>
            </ToolCard>
          </div>
        </>
      )}

      {mode === 'file' && (
        <>
          <ToolCard>
            <div className="flex flex-wrap items-center gap-3">
              <label
                className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed px-4 py-3 text-[12px] transition-colors hover:bg-[var(--color-surface-2)]"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                <UploadCloud size={16} color="var(--color-accent)" />
                {fileName ? `${fileName} · ${formatSize(fileSize)}` : L('选择任意文件（图片 / PDF / 音频 / 任意二进制）', 'Choose any file (image / PDF / audio / binary)')}
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <ToggleChip active={asDataUrl} onClick={() => setAsDataUrl((v) => !v)}>
                Data URL
              </ToggleChip>
            </div>
          </ToolCard>
          {fileMime.startsWith('image/') && (
            <ToolCard title={L('图片预览', 'Image preview')}>
              <img src={fileDataUrl} alt={fileName} className="max-h-[220px] rounded-[var(--radius-md)] object-contain" />
            </ToolCard>
          )}
          {fileMime.startsWith('audio/') && (
            <ToolCard title={L('音频试听', 'Audio preview')}>
              <audio controls src={fileDataUrl} className="w-full" />
            </ToolCard>
          )}
          <ToolCard
            title={L('Base64 输出', 'Base64 output')}
            right={<CopyButton text={fileOutput} label={L('复制', 'Copy')} />}
          >
            {fileOutput ? (
              <>
                <textarea
                  readOnly
                  value={fileOutput}
                  rows={8}
                  onFocus={(e) => e.currentTarget.select()}
                  className={`${fieldCls} ${monoCls} min-h-[160px] resize-y break-all`}
                  style={fieldStyle}
                />
                <p className="mt-2 text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {formatSize(fileSize)} → {fileOutput.length.toLocaleString()} {L('字符', 'chars')} · Base64 {L('约增大 33%', '≈ 33% larger')}
                </p>
              </>
            ) : (
              <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
                {L('选择文件后自动生成 Base64 字符串', 'Pick a file to generate Base64')}
              </p>
            )}
          </ToolCard>
        </>
      )}

      {mode === 'decode' && (
        <>
          <ToolCard title={L('粘贴 Base64 或 Data URL', 'Paste Base64 or Data URL')}>
            <textarea
              value={decodeInput}
              onChange={(e) => setDecodeInput(e.target.value)}
              rows={6}
              placeholder="data:image/png;base64,iVBORw0KGgo… / iVBORw0KGgo…"
              className={`${fieldCls} ${monoCls} min-h-[130px] resize-y break-all`}
              style={fieldStyle}
              spellCheck={false}
            />
          </ToolCard>
          {decoded && !decoded.ok ? (
            <p className="text-[12px]" style={{ color: 'var(--color-error)' }}>
              {L('解析失败：', 'Decode failed: ')}
              {decoded.error}
            </p>
          ) : null}
          {decoded?.ok ? (
            <ToolCard
              title={`${L('识别结果', 'Detected')}: ${decoded.mime} · ${formatSize(decoded.bytes.length)}`}
              right={
                <div className="flex items-center gap-2">
                  {decoded.mime.startsWith('text/') || decoded.mime === 'application/json' ? (
                    <Button variant="secondary" size="sm" onClick={swapDecodedToText}>
                      {L('转到文本解码', 'Open as text')}
                    </Button>
                  ) : null}
                  <Button variant="primary" size="sm" onClick={() => void saveDecoded()} icon={<Download size={13} />}>
                    {L('保存文件', 'Save file')}
                  </Button>
                </div>
              }
            >
              {decoded.mime.startsWith('image/') && decodedUrl ? (
                <img src={decodedUrl} alt="decoded" className="max-h-[320px] rounded-[var(--radius-md)] object-contain" />
              ) : decoded.mime.startsWith('audio/') && decodedUrl ? (
                <audio controls src={decodedUrl} className="w-full" />
              ) : decoded.mime.startsWith('video/') && decodedUrl ? (
                <video controls src={decodedUrl} className="max-h-[320px] w-full rounded-[var(--radius-md)]" />
              ) : decoded.textPreview ? (
                <pre
                  className={`${monoCls} m-0 max-h-[300px] overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-md)] p-3`}
                  style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
                >
                  {decoded.textPreview}
                </pre>
              ) : (
                <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {L('二进制数据，无内联预览，可直接保存为文件。', 'Binary payload — no inline preview, save it to disk.')}
                </p>
              )}
            </ToolCard>
          ) : null}
        </>
      )}
    </ToolPage>
  );
}