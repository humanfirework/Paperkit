import { useMemo, useState } from 'react';
import { ArrowLeftRight, Ruler } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  CopyButton,
  ToolCard,
  ToolPage,
  ToggleChip,
  fieldCls,
  fieldStyle,
  monoCls,
  useLang,
} from '../_shared/ToolPage';
import {
  TEMP_UNITS,
  UNIT_TABLE,
  convertUnit,
  type UnitCategory,
} from '../../lib/devTools';

const CATEGORIES: { id: UnitCategory; zh: string; en: string }[] = [
  { id: 'length', zh: '长度', en: 'Length' },
  { id: 'mass', zh: '重量', en: 'Mass' },
  { id: 'temperature', zh: '温度', en: 'Temperature' },
  { id: 'area', zh: '面积', en: 'Area' },
  { id: 'volume', zh: '体积', en: 'Volume' },
  { id: 'data', zh: '存储', en: 'Data' },
  { id: 'time', zh: '时间', en: 'Time' },
];

const formatNumber = (n: number): string => {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e15 || abs < 1e-9) return n.toExponential(6);
  const rounded = Number(n.toPrecision(10));
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 10 });
};

const defaults: Record<UnitCategory, [string, string]> = {
  length: ['m', 'cm'],
  mass: ['kg', 'jin'],
  temperature: ['c', 'f'],
  area: ['m2', 'mu'],
  volume: ['l', 'ml'],
  data: ['mb', 'kb'],
  time: ['h', 'min'],
};

export default function UnitConverterPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [category, setCategory] = useState<UnitCategory>('length');
  const [from, setFrom] = useState('m');
  const [to, setTo] = useState('cm');
  const [value, setValue] = useState('1');

  const units = useMemo(
    () =>
      category === 'temperature'
        ? TEMP_UNITS.map((u) => ({ id: u.id, label: L(u.zh, u.en) }))
        : UNIT_TABLE[category].map((u) => ({ id: u.id, label: L(u.zh, u.en) })),
    [category, L],
  );

  const numeric = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(numeric);
  const result = valid ? convertUnit(category, numeric, from, to) : NaN;

  const switchCategory = (next: UnitCategory) => {
    setCategory(next);
    const [f, toUnit] = defaults[next];
    setFrom(f);
    setTo(toUnit);
  };

  return (
    <ToolPage
      title={t('modules.unit-converter.title', '单位换算')}
      description={t('modules.unit-converter.pageDesc', '常用单位实时换算：长度、重量、温度、面积、体积、数据存储与时间。')}
      icon={<Ruler size={20} color="var(--color-accent)" />}
    >
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <ToggleChip key={c.id} active={category === c.id} onClick={() => switchCategory(c.id)}>
            {L(c.zh, c.en)}
          </ToggleChip>
        ))}
      </div>

      <ToolCard>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[140px] flex-1 flex-col gap-1.5">
            <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {L('数值', 'Value')}
            </span>
            <input
              type="number"
              className={fieldCls}
              style={fieldStyle}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <label className="flex min-w-[150px] flex-1 flex-col gap-1.5">
            <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {L('从', 'From')}
            </span>
            <select
              className={fieldCls}
              style={fieldStyle}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            title={L('交换', 'Swap')}
            className="flex h-[36px] w-[36px] items-center justify-center rounded-[var(--radius-md)] border transition-colors hover:bg-[var(--color-surface-2)]"
            style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
          >
            <ArrowLeftRight size={14} />
          </button>
          <label className="flex min-w-[150px] flex-1 flex-col gap-1.5">
            <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {L('到', 'To')}
            </span>
            <select
              className={fieldCls}
              style={fieldStyle}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div
          className="mt-4 flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-4 py-3"
          style={{ backgroundColor: 'var(--color-surface-2)' }}
        >
          <span className={`${monoCls} min-w-0 flex-1 break-all text-[16px]`} style={{ color: 'var(--color-text)' }}>
            {valid ? formatNumber(result) : '—'}
          </span>
          <CopyButton text={valid ? String(result) : ''} label={L('复制', 'Copy')} />
        </div>
      </ToolCard>

      {valid && units.length > 2 ? (
        <ToolCard title={L('换算到全部单位', 'All units')}>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {units.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] px-3 py-1.5 text-[12px]"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                <span style={{ color: 'var(--color-text-muted)' }}>{u.label}</span>
                <span className={`${monoCls} truncate`} style={{ color: 'var(--color-text)' }}>
                  {formatNumber(convertUnit(category, numeric, from, u.id))}
                </span>
              </div>
            ))}
          </div>
        </ToolCard>
      ) : null}
    </ToolPage>
  );
}