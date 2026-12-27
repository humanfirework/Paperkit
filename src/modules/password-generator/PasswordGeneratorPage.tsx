import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, toast } from '../../components/ui';
import {
  CopyButton,
  ToolCard,
  ToolPage,
  ToggleChip,
  monoCls,
  useLang,
} from '../_shared/ToolPage';
import { generatePassword, passwordStrength } from '../../lib/devTools';

const STRENGTH_COLORS = ['#9ca3af', '#ef4444', '#f59e0b', '#3b82f6', '#22c55e'];

export default function PasswordGeneratorPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [length, setLength] = useState(20);
  const [lower, setLower] = useState(true);
  const [upper, setUpper] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [pwd, setPwd] = useState('');

  const regen = useCallback(() => {
    const next = generatePassword({ length, lower, upper, digits, symbols });
    setPwd(next);
    if (!next) toast.info(L('至少选择一种字符类型', 'Select at least one character set'));
  }, [length, lower, upper, digits, symbols, L]);

  useEffect(() => {
    regen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length, lower, upper, digits, symbols]);

  const score = passwordStrength(pwd);
  const count = 10 + (lower ? 26 : 0) + (upper ? 26 : 0) + (symbols ? 25 : 0);

  return (
    <ToolPage
      title={t('modules.password-generator.title', '密码生成')}
      description={t('modules.password-generator.pageDesc', '使用系统加密随机数生成高强度密码，全部在本地完成，不联网、不保存。')}
      icon={<ShieldCheck size={20} color="var(--color-accent)" />}
    >
      <ToolCard>
        <div
          className="flex items-center gap-3 rounded-[var(--radius-md)] px-4 py-3"
          style={{ backgroundColor: 'var(--color-surface-2)', minHeight: 56 }}
        >
          <span className={`${monoCls} min-w-0 flex-1 break-all text-[16px]`} style={{ color: 'var(--color-text)' }}>
            {pwd || '—'}
          </span>
          <CopyButton text={pwd} label={L('复制', 'Copy')} />
          <button
            type="button"
            onClick={regen}
            title={L('重新生成', 'Regenerate')}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border transition-colors hover:bg-[var(--color-surface)]"
            style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
          >
            <RefreshCw size={13} />
          </button>
        </div>

        {/* Strength meter */}
        <div className="mt-3 flex items-center gap-2">
          <div className="flex flex-1 gap-1">
            {[1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="h-1.5 flex-1 rounded-full"
                style={{ backgroundColor: score >= i ? STRENGTH_COLORS[score] : 'var(--color-border)' }}
              />
            ))}
          </div>
          <span className="text-[11px]" style={{ color: STRENGTH_COLORS[score] }}>
            {[L('无', 'None'), L('弱', 'Weak'), L('中', 'Fair'), L('强', 'Strong'), L('很强', 'Excellent')][score]}
          </span>
        </div>
      </ToolCard>

      <ToolCard title={L('生成选项', 'Options')}>
        <div className="flex flex-col gap-4">
          <label className="flex items-center gap-3 text-[13px]" style={{ color: 'var(--color-text)' }}>
            <span className="w-20 shrink-0">{L('长度', 'Length')}</span>
            <input
              type="range"
              min={6}
              max={64}
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
              className="flex-1"
              style={{ accentColor: 'var(--color-accent)' }}
            />
            <span className="w-14 text-right tabular-nums">{length}</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <ToggleChip active={lower} onClick={() => setLower((v) => !v)}>
              a-z {L('小写', 'lower')}
            </ToggleChip>
            <ToggleChip active={upper} onClick={() => setUpper((v) => !v)}>
              A-Z {L('大写', 'upper')}
            </ToggleChip>
            <ToggleChip active={digits} onClick={() => setDigits((v) => !v)}>
              0-9 {L('数字', 'digits')}
            </ToggleChip>
            <ToggleChip active={symbols} onClick={() => setSymbols((v) => !v)}>
              !@# {L('符号', 'symbols')}
            </ToggleChip>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L(`字符池约 ${count} 个字符，组合数约 ${count > 0 ? (Math.log10(count) * length).toFixed(0) : 0} 位十进制数`, `Pool ≈ ${count} chars · ~${count > 0 ? (Math.log10(count) * length).toFixed(0) : 0} decimal digits of entropy`)}
            </span>
            <Button variant="primary" size="sm" onClick={regen} icon={<RefreshCw size={13} />}>
              {L('生成新密码', 'Generate')}
            </Button>
          </div>
        </div>
      </ToolCard>
    </ToolPage>
  );
}