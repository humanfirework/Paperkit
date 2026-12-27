import { useMemo, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CopyButton,
  ToolCard,
  ToolPage,
  fieldCls,
  fieldStyle,
  monoCls,
  useLang,
} from '../_shared/ToolPage';
import { decodeJwt } from '../../lib/devTools';

const toDate = (v: unknown): string => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const d = new Date(v * 1000);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
};

export default function JwtDecoderPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [token, setToken] = useState('');

  const decoded = useMemo(() => {
    if (!token.trim()) return null;
    try {
      return { ok: true as const, data: decodeJwt(token) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [token]);

  const payload = decoded?.ok ? decoded.data.payload : null;
  const exp = payload?.exp;
  const iat = payload?.iat;
  const expired =
    typeof exp === 'number' ? exp * 1000 < Date.now() : null;
  const headerText = decoded?.ok ? JSON.stringify(decoded.data.header, null, 2) : '';
  const payloadText = decoded?.ok ? JSON.stringify(decoded.data.payload, null, 2) : '';

  return (
    <ToolPage
      title={t('modules.jwt-decoder.title', 'JWT 解析')}
      description={t('modules.jwt-decoder.pageDesc', '在本地解码 JWT 的 Header 与 Payload 并格式化展示；不会上传，也不验证签名。')}
      icon={<KeyRound size={20} color="var(--color-accent)" />}
    >
      <ToolCard title={L('粘贴 JWT', 'Paste JWT')}>
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          rows={3}
          placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…"
          className={`${fieldCls} ${monoCls} min-h-[76px] resize-y break-all`}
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
        <>
          {(typeof iat === 'number' || typeof exp === 'number' || expired !== null) && (
            <ToolCard title={L('时间信息', 'Timestamps')}>
              <div className="flex flex-wrap gap-x-8 gap-y-2 text-[12px]">
                {typeof iat === 'number' ? (
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    iat: {toDate(iat)}
                  </span>
                ) : null}
                {typeof exp === 'number' ? (
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    exp: {toDate(exp)}
                  </span>
                ) : null}
                {expired !== null ? (
                  <span
                    className="rounded px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: expired ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.12)',
                      color: expired ? 'var(--color-error)' : 'var(--color-success)',
                    }}
                  >
                    {expired ? L('已过期', 'Expired') : L('仍在有效期内', 'Not expired')}
                  </span>
                ) : null}
              </div>
            </ToolCard>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <ToolCard
              title="Header"
              right={<CopyButton text={headerText} label={L('复制', 'Copy')} />}
            >
              <pre className={`${monoCls} m-0 overflow-auto whitespace-pre-wrap break-all`} style={{ color: 'var(--color-text)' }}>
                {headerText}
              </pre>
            </ToolCard>
            <ToolCard
              title="Payload"
              right={<CopyButton text={payloadText} label={L('复制', 'Copy')} />}
            >
              <pre className={`${monoCls} m-0 max-h-[360px] overflow-auto whitespace-pre-wrap break-all`} style={{ color: 'var(--color-text)' }}>
                {payloadText}
              </pre>
            </ToolCard>
          </div>
          <ToolCard
            title="Signature"
            right={<CopyButton text={decoded.data.signature} label={L('复制', 'Copy')} />}
          >
            <p className={`${monoCls} m-0 break-all`} style={{ color: 'var(--color-text-muted)' }}>
              {decoded.data.signature || L('（无签名）', '(none)')}
            </p>
            <p className="mt-2 text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('提示：本工具只做 Base64URL 解码展示，不代表签名有效。', 'Note: this only decodes Base64URL; it does not verify the signature.')}
            </p>
          </ToolCard>
        </>
      ) : null}
    </ToolPage>
  );
}