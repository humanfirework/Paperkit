import { useMemo, useState } from 'react';
import { FileDiff } from 'lucide-react';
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
import { diffLines } from '../../lib/devTools';

export default function TextDiffPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);

  const result = useMemo(() => diffLines(left, right), [left, right]);
  const visibleRows = onlyDiff ? result.rows.filter((r) => r.type !== 'same') : result.rows;
  const unified = useMemo(
    () =>
      result.rows
        .map((r) => `${r.type === 'add' ? '+ ' : r.type === 'del' ? '- ' : '  '}${r.text}`)
        .join('\n'),
    [result],
  );

  return (
    <ToolPage
      title={t('modules.text-diff.title', '文本对比')}
      description={t('modules.text-diff.pageDesc', '逐行 LCS 对比两段文本，绿色为新增，红色为删除，适合对比代码与文稿。')}
      icon={<FileDiff size={20} color="var(--color-accent)" />}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <ToolCard title={L('原始文本 A', 'Original A')}>
          <textarea
            value={left}
            onChange={(e) => setLeft(e.target.value)}
            rows={7}
            placeholder={L('粘贴修改前的文本…', 'Paste original text…')}
            className={`${fieldCls} ${monoCls} min-h-[150px] resize-y`}
            style={fieldStyle}
            spellCheck={false}
          />
        </ToolCard>
        <ToolCard title={L('修改后文本 B', 'Modified B')}>
          <textarea
            value={right}
            onChange={(e) => setRight(e.target.value)}
            rows={7}
            placeholder={L('粘贴修改后的文本…', 'Paste modified text…')}
            className={`${fieldCls} ${monoCls} min-h-[150px] resize-y`}
            style={fieldStyle}
            spellCheck={false}
          />
        </ToolCard>
      </div>

      <ToolCard
        title={
          <span className="flex items-center gap-3">
            {L('差异结果', 'Diff')}
            <span className="text-[11px] font-normal" style={{ color: 'var(--color-success)' }}>
              +{result.added}
            </span>
            <span className="text-[11px] font-normal" style={{ color: 'var(--color-error)' }}>
              -{result.removed}
            </span>
          </span>
        }
        right={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyDiff((v) => !v)}
              className="rounded-[var(--radius-sm)] border px-2 py-1 text-[11px]"
              style={{
                borderColor: onlyDiff ? 'var(--color-accent)' : 'var(--color-border)',
                color: onlyDiff ? 'var(--color-accent)' : 'var(--color-text-muted)',
              }}
            >
              {onlyDiff ? L('显示全部', 'Show all') : L('仅显示差异', 'Only changes')}
            </button>
            <CopyButton text={unified} label={L('复制结果', 'Copy diff')} />
          </div>
        }
      >
        {left === '' && right === '' ? (
          <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
            {L('在上方两侧粘贴文本即可实时对比', 'Paste text on both sides to compare in real time')}
          </p>
        ) : visibleRows.length === 0 ? (
          <p className="text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
            {L('两侧完全相同', 'No differences')}
          </p>
        ) : (
          <div
            className="max-h-[420px] overflow-auto rounded-[var(--radius-md)] border"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {visibleRows.map((row, idx) => {
              const isAdd = row.type === 'add';
              const isDel = row.type === 'del';
              return (
                <div
                  key={idx}
                  className={`${monoCls} flex gap-2 px-3 py-0.5`}
                  style={{
                    backgroundColor: isAdd
                      ? 'rgba(34, 197, 94, 0.10)'
                      : isDel
                        ? 'rgba(239, 68, 68, 0.10)'
                        : 'transparent',
                    color: 'var(--color-text)',
                  }}
                >
                  <span className="w-4 shrink-0 select-none opacity-70">
                    {isAdd ? '+' : isDel ? '-' : ' '}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-all">{row.text || ' '}</span>
                </div>
              );
            })}
          </div>
        )}
      </ToolCard>
    </ToolPage>
  );
}