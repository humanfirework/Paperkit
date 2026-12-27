import { useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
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

const pad2 = (n: number): string => String(n).padStart(2, '0');

const toLocalInput = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

export default function TimestampToolsPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [now, setNow] = useState(() => Date.now());
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [unit, setUnit] = useState<'auto' | 's' | 'ms'>('auto');
  const [dateInput, setDateInput] = useState(() => toLocalInput(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parsedMs = useMemo(() => {
    const raw = tsInput.trim();
    if (!raw || !/^-?\d+(\.\d+)?$/.test(raw)) return null;
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    const mode = unit === 'auto' ? (Math.abs(n) >= 1e11 ? 'ms' : 's') : unit;
    return mode === 'ms' ? Math.round(n) : Math.round(n * 1000);
  }, [tsInput, unit]);

  const parsedDate = useMemo(() => {
    if (!parsedMs) return null;
    const d = new Date(parsedMs);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [parsedMs]);

  const dateToMs = useMemo(() => {
    if (!dateInput) return null;
    const d = new Date(dateInput);
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }, [dateInput]);

  const nowSec = String(Math.floor(now / 1000));
  const nowMs = String(now);

  return (
    <ToolPage
      title={t('modules.timestamp-tools.title', '时间戳转换')}
      description={t('modules.timestamp-tools.pageDesc', 'Unix 时间戳与日期互转，复制、比对、调试都方便。')}
      icon={<Clock size={20} color="var(--color-accent)" />}
    >
      {/* Live clock */}
      <ToolCard title={L('当前时间', 'Current time')}>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: L('本地时间', 'Local time'), value: new Date(now).toLocaleString() },
            { label: L('Unix 秒', 'Unix seconds'), value: nowSec },
            { label: L('Unix 毫秒', 'Unix milliseconds'), value: nowMs },
          ].map((item) => (
            <div
              key={item.label}
              className="flex flex-col gap-1.5 rounded-[var(--radius-md)] p-3"
              style={{ backgroundColor: 'var(--color-surface-2)' }}
            >
              <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                {item.label}
              </span>
              <div className="flex items-center justify-between gap-2">
                <span className={`${monoCls} truncate`} style={{ color: 'var(--color-text)' }} title={item.value}>
                  {item.value}
                </span>
                <CopyButton text={item.value} label={L('复制', 'Copy')} />
              </div>
            </div>
          ))}
        </div>
      </ToolCard>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Timestamp -> date */}
        <ToolCard title={L('时间戳 → 日期', 'Timestamp → Date')}>
          <div className="flex gap-2">
            <Field label={L('时间戳', 'Timestamp')}>
              <input
                className={fieldCls}
                style={fieldStyle}
                value={tsInput}
                onChange={(e) => setTsInput(e.target.value)}
                placeholder="1700000000"
              />
            </Field>
            <Field label={L('单位', 'Unit')}>
              <select
                className={fieldCls}
                style={{ ...fieldStyle, width: 104 }}
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'auto' | 's' | 'ms')}
              >
                <option value="auto">{L('自动', 'Auto')}</option>
                <option value="s">{L('秒', 'Seconds')}</option>
                <option value="ms">{L('毫秒', 'Millis')}</option>
              </select>
            </Field>
          </div>
          {parsedDate ? (
            <dl className="mt-3 flex flex-col gap-1.5 text-[12px]">
              {[
                [L('本地时间', 'Local'), parsedDate.toLocaleString()],
                [L('UTC 时间', 'UTC'), parsedDate.toUTCString()],
                ['ISO 8601', parsedDate.toISOString()],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <dt style={{ color: 'var(--color-text-subtle)' }}>{k}</dt>
                  <dd className={`${monoCls} flex items-center gap-2 truncate`} style={{ color: 'var(--color-text)' }}>
                    <span className="truncate">{v}</span>
                    <CopyButton text={v} label={L('复制', 'Copy')} />
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('请输入有效的数字时间戳', 'Enter a valid numeric timestamp')}
            </p>
          )}
        </ToolCard>

        {/* Date -> timestamp */}
        <ToolCard title={L('日期 → 时间戳', 'Date → Timestamp')}>
          <Field label={L('选择日期与时间（本地时区）', 'Pick date & time (local timezone)')}>
            <input
              type="datetime-local"
              step={1}
              className={fieldCls}
              style={fieldStyle}
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
            />
          </Field>
          {dateToMs !== null ? (
            <div className="mt-3 flex flex-col gap-2 text-[12px]">
              {[
                { label: L('秒时间戳', 'Seconds'), value: String(Math.floor(dateToMs / 1000)) },
                { label: L('毫秒时间戳', 'Milliseconds'), value: String(dateToMs) },
                { label: 'ISO 8601', value: new Date(dateToMs).toISOString() },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3">
                  <span style={{ color: 'var(--color-text-subtle)' }}>{row.label}</span>
                  <span className={`${monoCls} flex items-center gap-2`} style={{ color: 'var(--color-text)' }}>
                    {row.value}
                    <CopyButton text={row.value} label={L('复制', 'Copy')} />
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('请选择有效的日期时间', 'Pick a valid date and time')}
            </p>
          )}
        </ToolCard>
      </div>
    </ToolPage>
  );
}