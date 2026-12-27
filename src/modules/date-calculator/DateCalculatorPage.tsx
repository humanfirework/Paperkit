import { useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Field,
  ToolCard,
  ToolPage,
  fieldCls,
  fieldStyle,
  useLang,
} from '../_shared/ToolPage';

const pad2 = (n: number): string => String(n).padStart(2, '0');
const toISO = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYMD = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};
const dayNumber = (s: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
};

function calendarDiff(start: Date, end: Date): { years: number; months: number; days: number } {
  let [y1, m1, d1] = [start.getFullYear(), start.getMonth(), start.getDate()];
  let [y2, m2, d2] = [end.getFullYear(), end.getMonth(), end.getDate()];
  const sign = y2 < y1 || (y2 === y1 && (m2 < m1 || (m2 === m1 && d2 < d1))) ? -1 : 1;
  if (sign < 0) {
    [y1, y2] = [y2, y1];
    [m1, m2] = [m2, m1];
    [d1, d2] = [d2, d1];
  }
  let years = y2 - y1;
  let months = m2 - m1;
  let days = d2 - d1;
  if (days < 0) {
    months -= 1;
    const prevMonthLast = new Date(y2, m2, 0).getDate();
    days += prevMonthLast;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

export default function DateCalculatorPage() {
  const { t } = useTranslation();
  const L = useLang();
  const today = toISO(new Date());
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [birth, setBirth] = useState('2004-01-01');
  const [base, setBase] = useState(today);
  const [offset, setOffset] = useState('30');

  const diff = useMemo(() => {
    const a = parseYMD(start);
    const b = parseYMD(end);
    if (!a || !b || a.getTime() > b.getTime()) return null;
    const d1 = dayNumber(start) ?? 0;
    const d2 = dayNumber(end) ?? 0;
    return { total: d2 - d1, ...calendarDiff(a, b) };
  }, [start, end]);

  const age = useMemo(() => {
    const b = parseYMD(birth);
    if (!b) return null;
    const n = new Date();
    const yd = calendarDiff(b, n);
    const days = (dayNumber(today) ?? 0) - (dayNumber(birth) ?? 0);
    return { ...yd, daysOld: days };
  }, [birth, today]);

  const shifted = useMemo(() => {
    const b = parseYMD(base);
    const n = Number(offset);
    if (!b || !Number.isFinite(n)) return null;
    const d = new Date(b.getFullYear(), b.getMonth(), b.getDate() + Math.trunc(n));
    return toISO(d);
  }, [base, offset]);

  const cardCls = 'flex flex-col gap-1';
  const statStyle = { color: 'var(--color-text)' };

  return (
    <ToolPage
      title={t('modules.date-calculator.title', '日期计算')}
      description={t('modules.date-calculator.pageDesc', '计算两个日期之间相差多少天、年龄是多少，以及日期的加减。')}
      icon={<CalendarDays size={20} color="var(--color-accent)" />}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <ToolCard title={L('日期间隔', 'Days between dates')}>
          <div className="flex flex-wrap gap-3">
            <Field label={L('开始日期', 'Start date')}>
              <input type="date" className={fieldCls} style={fieldStyle} value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label={L('结束日期', 'End date')}>
              <input type="date" className={fieldCls} style={fieldStyle} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          {diff ? (
            <div className="mt-3 flex flex-col gap-1.5 text-[13px]">
              <div className={cardCls}>
                <span style={{ color: 'var(--color-text-subtle)' }}>{L('相差总天数', 'Total days')}</span>
                <strong className="text-[20px]" style={statStyle}>
                  {diff.total} {L('天', 'days')}
                </strong>
              </div>
              <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
                {L('约', 'About')} {diff.years} {L('年', 'years')} {diff.months} {L('个月', 'months')} {diff.days} {L('天', 'days')}
                {' · '}
                {(diff.total / 7).toFixed(1)} {L('周', 'weeks')}
              </span>
            </div>
          ) : (
            <p className="mt-3 text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('结束日期需要不早于开始日期', 'End date must not be earlier than start date')}
            </p>
          )}
        </ToolCard>

        <ToolCard title={L('年龄计算', 'Age calculator')}>
          <Field label={L('出生日期', 'Date of birth')}>
            <input type="date" className={fieldCls} style={fieldStyle} value={birth} onChange={(e) => setBirth(e.target.value)} />
          </Field>
          {age ? (
            <div className="mt-3 flex flex-col gap-1.5 text-[13px]">
              <strong className="text-[20px]" style={statStyle}>
                {age.years} {L('岁', 'years old')} {age.months} {L('个月', 'months')}
              </strong>
              <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
                {L('精确到天：', 'Exact: ')}
                {age.years} {L('年', 'y')} {age.months} {L('个月', 'm')} {age.days} {L('天', 'd')} · {L('共', 'Total')} {age.daysOld} {L('天', 'days')}
              </span>
            </div>
          ) : (
            <p className="mt-3 text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('请选择出生日期', 'Pick a date of birth')}
            </p>
          )}
        </ToolCard>
      </div>

      <ToolCard title={L('日期加减', 'Add / subtract days')}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={L('基准日期', 'Base date')}>
            <input type="date" className={fieldCls} style={fieldStyle} value={base} onChange={(e) => setBase(e.target.value)} />
          </Field>
          <Field label={L('偏移天数（负数为往前）', 'Offset in days (negative = earlier)')}>
            <input type="number" className={fieldCls} style={fieldStyle} value={offset} onChange={(e) => setOffset(e.target.value)} />
          </Field>
          <div
            className="flex h-[38px] min-w-[180px] flex-1 items-center rounded-[var(--radius-md)] px-3 text-[14px] font-semibold"
            style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text)' }}
          >
            {shifted ?? '—'}
          </div>
        </div>
      </ToolCard>
    </ToolPage>
  );
}