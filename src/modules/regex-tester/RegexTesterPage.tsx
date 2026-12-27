import { useMemo, useState } from 'react';
import { Regex } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ToolCard,
  ToolPage,
  ToggleChip,
  fieldCls,
  fieldStyle,
  monoCls,
  useLang,
} from '../_shared/ToolPage';

const FLAGS: { id: string; label: string; hint: string }[] = [
  { id: 'g', label: 'g', hint: '全局' },
  { id: 'i', label: 'i', hint: '忽略大小写' },
  { id: 'm', label: 'm', hint: '多行' },
  { id: 's', label: 's', hint: '点匹配换行' },
  { id: 'u', label: 'u', hint: 'Unicode' },
];

interface MatchRow {
  index: number;
  value: string;
  groups: string[];
}

export default function RegexTesterPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [pattern, setPattern] = useState('\\b\\w+@\\w+\\.\\w+\\b');
  const [flags, setFlags] = useState('gi');
  const [text, setText] = useState('Contact us at support@paperkit.app or dev@example.com.');

  const { matches, error } = useMemo(() => {
    if (!pattern) return { matches: [] as MatchRow[], error: '' };
    let re: RegExp;
    try {
      re = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`);
    } catch (err) {
      return { matches: [] as MatchRow[], error: err instanceof Error ? err.message : String(err) };
    }
    const rows: MatchRow[] = [];
    let m: RegExpExecArray | null = null;
    let guard = 0;
    while ((m = re.exec(text)) !== null && guard < 1000) {
      guard += 1;
      rows.push({ index: m.index, value: m[0], groups: m.slice(1) });
      if (m[0].length === 0) re.lastIndex += 1;
      if (!flags.includes('g')) break;
    }
    return { matches: rows, error: '' };
  }, [pattern, flags, text]);

  const toggleFlag = (id: string) =>
    setFlags((prev) => (prev.includes(id) ? prev.replace(id, '') : prev + id));

  return (
    <ToolPage
      title={t('modules.regex-tester.title', '正则测试')}
      description={t('modules.regex-tester.pageDesc', '输入正则表达式与测试文本，实时查看匹配结果与捕获分组。')}
      icon={<Regex size={20} color="var(--color-accent)" />}
    >
      <ToolCard>
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className={`${monoCls} shrink-0`} style={{ color: 'var(--color-text-subtle)' }}>
              /
            </span>
            <input
              className={`${fieldCls} ${monoCls}`}
              style={fieldStyle}
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="\\d+"
              spellCheck={false}
            />
            <span className={`${monoCls} shrink-0`} style={{ color: 'var(--color-text-subtle)' }}>
              /{flags}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FLAGS.map((f) => (
              <ToggleChip key={f.id} active={flags.includes(f.id)} onClick={() => toggleFlag(f.id)}>
                {f.label} · {L(f.hint, { g: 'global', i: 'ignore case', m: 'multiline', s: 'dotall', u: 'unicode' }[f.id] ?? f.hint)}
              </ToggleChip>
            ))}
          </div>
          {error ? (
            <p className="text-[12px]" style={{ color: 'var(--color-error)' }}>
              {L('正则语法错误：', 'Invalid regular expression: ')}
              {error}
            </p>
          ) : (
            <p className="text-[12px]" style={{ color: 'var(--color-success)' }}>
              {L(`匹配到 ${matches.length} 处`, `${matches.length} match${matches.length === 1 ? '' : 'es'}`)}
            </p>
          )}
        </div>
      </ToolCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <ToolCard title={L('测试文本', 'Test text')}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            className={`${fieldCls} ${monoCls} min-h-[220px] resize-y`}
            style={fieldStyle}
            spellCheck={false}
          />
        </ToolCard>
        <ToolCard title={L('匹配结果', 'Matches')}>
          {matches.length === 0 ? (
            <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {L('暂无匹配', 'No matches yet')}
            </p>
          ) : (
            <div className="flex max-h-[260px] flex-col gap-1.5 overflow-auto">
              {matches.map((m, i) => (
                <div
                  key={`${m.index}-${i}`}
                  className="rounded-[var(--radius-md)] px-3 py-2"
                  style={{ backgroundColor: 'var(--color-surface-2)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                      #{i + 1} @ {m.index}
                    </span>
                    <span className={`${monoCls} min-w-0 flex-1 break-all`} style={{ color: 'var(--color-text)' }}>
                      {m.value}
                    </span>
                  </div>
                  {m.groups.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1.5 pl-1">
                      {m.groups.map((g, gi) => (
                        <span
                          key={gi}
                          className="rounded px-1.5 py-0.5 text-[11px]"
                          style={{ backgroundColor: 'var(--color-accent-soft)', color: 'var(--color-accent)' }}
                        >
                          ${gi + 1} = {g ?? '(undefined)'}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </ToolCard>
      </div>
    </ToolPage>
  );
}