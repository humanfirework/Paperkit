import { useMemo, useState } from 'react';
import { Binary } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
import { formatInBase, parseInBase } from '../../lib/devTools';

const COMMON = [2, 8, 10, 16, 36];

export default function BaseConverterPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [raw, setRaw] = useState('255');
  const [inputBase, setInputBase] = useState(10);
  const [targetBase, setTargetBase] = useState(36);

  const parsed = useMemo(() => parseInBase(raw, inputBase), [raw, inputBase]);
  const rows = useMemo(() => {
    if (parsed === null) return [];
    const bases = Array.from(new Set([...COMMON, targetBase])).sort((a, b) => a - b);
    return bases.map((b) => ({ base: b, value: formatInBase(parsed, b) }));
  }, [parsed, targetBase]);

  return (
    <ToolPage
      title={t('modules.base-converter.title', '进制转换')}
      description={t('modules.base-converter.pageDesc', '2～36 任意进制互转，使用 BigInt 支持任意长度的整数。')}
      icon={<Binary size={20} color="var(--color-accent)" />}
    >
      <ToolCard>
        <div className="flex flex-wrap gap-3">
          <div className="min-w-[220px] flex-1">
            <Field label={L('输入数值', 'Value')}>
              <input
                className={`${fieldCls} ${monoCls}`}
                style={fieldStyle}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="255 / ff / 11111111"
                spellCheck={false}
              />
            </Field>
          </div>
          <Field label={L('输入进制 (2–36)', 'Input base (2–36)')}>
            <input
              type="number"
              min={2}
              max={36}
              className={fieldCls}
              style={{ ...fieldStyle, width: 110 }}
              value={inputBase}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 2 && n <= 36) setInputBase(n);
              }}
            />
          </Field>
          <Field label={L('附加目标进制', 'Extra target base')}>
            <input
              type="number"
              min={2}
              max={36}
              className={fieldCls}
              style={{ ...fieldStyle, width: 130 }}
              value={targetBase}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 2 && n <= 36) setTargetBase(n);
              }}
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {L('快捷切换输入进制', 'Quick input base')}:
          </span>
          {COMMON.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setInputBase(b)}
              className="rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] transition-colors"
              style={{
                borderColor: inputBase === b ? 'var(--color-accent)' : 'var(--color-border)',
                backgroundColor: inputBase === b ? 'var(--color-accent-soft)' : 'transparent',
                color: inputBase === b ? 'var(--color-accent)' : 'var(--color-text-muted)',
              }}
            >
              {b} {L('进制', 'base')}
            </button>
          ))}
        </div>
      </ToolCard>

      <ToolCard title={L('转换结果', 'Result')}>
        {parsed === null ? (
          <p className="text-[12px]" style={{ color: 'var(--color-error)' }}>
            {L(
              `输入不是有效的 ${inputBase} 进制数（允许数字 0-9 与字母 a-z）`,
              `Not a valid base-${inputBase} number (digits 0-9 and letters a-z)`,
            )}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {rows.map((row) => (
              <div
                key={row.base}
                className="flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                <span
                  className="w-20 shrink-0 text-[11px] font-semibold"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  {row.base} {L('进制', 'base')}
                </span>
                <span
                  className={`${monoCls} min-w-0 flex-1 break-all`}
                  style={{ color: 'var(--color-text)' }}
                >
                  {row.value}
                </span>
                <CopyButton text={row.value} label={L('复制', 'Copy')} />
              </div>
            ))}
          </div>
        )}
      </ToolCard>
    </ToolPage>
  );
}