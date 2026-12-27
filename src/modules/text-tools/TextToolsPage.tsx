import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Braces,
  CaseSensitive,
  Check,
  Copy,
  Eraser,
  Link2,
  ListFilter,
  Type,
} from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import {
  convertCase,
  decodeUrl,
  dedupeLines,
  encodeUrl,
  formatJson,
  minifyJson,
  textStats,
  type TextStats,
} from './textUtils';

// src/modules/text-tools/TextToolsPage.tsx
// Small everyday text toolbox: JSON pretty/minify, URL encode/decode, case
// conversion, line de-duplication and character/word counts. Everything runs
// locally with no dependencies.

interface Action {
  id: string;
  label: string;
  icon: typeof Braces;
  run: (input: string) => { value: string; error?: string; stats?: TextStats };
}

export default function TextToolsPage() {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<TextStats | null>(null);

  const applyResult = (value: string, err?: string) => {
    setOutput(value);
    setError(err ?? null);
    setStats(null);
  };

  const actions: Action[] = [
    {
      id: 'json-format',
      label: t('text.jsonFormat'),
      icon: Braces,
      run: (text) => {
        const result = formatJson(text);
        return { value: result.value, error: result.ok ? undefined : result.error };
      },
    },
    {
      id: 'json-minify',
      label: t('text.jsonMinify'),
      icon: Braces,
      run: (text) => {
        const result = minifyJson(text);
        return { value: result.value, error: result.ok ? undefined : result.error };
      },
    },
    {
      id: 'url-encode',
      label: t('text.urlEncode'),
      icon: Link2,
      run: (text) => {
        const result = encodeUrl(text);
        return { value: result.value, error: result.ok ? undefined : result.error };
      },
    },
    {
      id: 'url-decode',
      label: t('text.urlDecode'),
      icon: Link2,
      run: (text) => {
        const result = decodeUrl(text);
        return { value: result.value, error: result.ok ? undefined : result.error };
      },
    },
    {
      id: 'upper',
      label: t('text.upper'),
      icon: CaseSensitive,
      run: (text) => ({ value: convertCase(text, 'upper') }),
    },
    {
      id: 'lower',
      label: t('text.lower'),
      icon: CaseSensitive,
      run: (text) => ({ value: convertCase(text, 'lower') }),
    },
    {
      id: 'title',
      label: t('text.titleCase'),
      icon: CaseSensitive,
      run: (text) => ({ value: convertCase(text, 'title') }),
    },
    {
      id: 'dedupe',
      label: t('text.dedupe'),
      icon: ListFilter,
      run: (text) => ({ value: dedupeLines(text) }),
    },
    {
      id: 'dedupe-sort',
      label: t('text.dedupeSort'),
      icon: ListFilter,
      run: (text) => ({ value: dedupeLines(text, { sort: true }) }),
    },
    {
      id: 'stats',
      label: t('text.stats'),
      icon: BarChart3,
      run: (text) => ({ value: '', stats: textStats(text) }),
    },
  ];

  const runAction = (action: Action) => {
    const result = action.run(input);
    if (result.stats) {
      setOutput('');
      setStats(result.stats);
      setError(null);
      return;
    }
    applyResult(result.value, result.error);
  };

  const copyOutput = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      toast.success(t('text.copied'));
    } catch {
      toast.error(t('text.copyFailed'));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ===== Header ===== */}
      <header
        className="flex shrink-0 items-center gap-3 border-b px-6 py-3"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Type size={17} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <h1
            className="text-[17px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            {t('modules.text-tools.title', '文本工具')}
          </h1>
          <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('modules.text-tools.desc')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setInput('');
            setOutput('');
            setError(null);
            setStats(null);
          }}
          className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors hover:bg-[var(--color-hover)]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <Eraser size={14} />
          {t('text.clear')}
        </button>
      </header>

      {/* ===== Actions ===== */}
      <div
        className="flex shrink-0 flex-wrap items-center gap-1.5 border-b px-6 py-2"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              onClick={() => runAction(action)}
              className="flex h-7 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
              style={{
                color:
                  action.id === 'stats'
                    ? 'var(--color-accent)'
                    : 'var(--color-text-muted)',
                backgroundColor:
                  action.id === 'stats' ? 'var(--color-accent-soft)' : undefined,
              }}
            >
              <Icon size={12} />
              {action.label}
            </button>
          );
        })}
      </div>

      {/* ===== Body ===== */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden px-6 py-4 lg:grid-cols-2">
        <section
          className="flex min-h-0 flex-col rounded-[var(--radius-lg)] border"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-3 py-2 text-[11px] font-medium"
            style={{
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-text-muted)',
            }}
          >
            <span>{t('text.input')}</span>
            <span style={{ color: 'var(--color-text-subtle)' }}>
              {input.length}
            </span>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('text.placeholder')}
            spellCheck={false}
            className="min-h-[200px] flex-1 resize-none bg-transparent px-3 py-2 text-[13px] leading-relaxed outline-none placeholder:opacity-50"
            style={{
              color: 'var(--color-text)',
              fontFamily: 'var(--font-mono)',
            }}
          />
        </section>

        <section
          className="flex min-h-0 flex-col rounded-[var(--radius-lg)] border"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div
            className="flex items-center justify-between gap-2 border-b px-3 py-2 text-[11px] font-medium"
            style={{
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-text-muted)',
            }}
          >
            <span>{t('text.output')}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void copyOutput()}
                disabled={!output}
                className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] transition-colors hover:bg-[var(--color-hover)] disabled:opacity-40"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <Copy size={11} />
                {t('text.copy')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!output) return;
                  setInput(output);
                  setOutput('');
                  setError(null);
                  setStats(null);
                }}
                disabled={!output}
                className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] transition-colors hover:bg-[var(--color-hover)] disabled:opacity-40"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <Check size={11} />
                {t('text.apply')}
              </button>
            </div>
          </div>

          {stats ? (
            <div className="flex flex-wrap gap-2 px-3 py-3">
              {[
                t('text.chars', { count: stats.chars }),
                t('text.charsNoSpaces', { count: stats.charsNoSpaces }),
                t('text.words', { count: stats.words }),
                t('text.lines', { count: stats.lines }),
                t('text.cjk', { count: stats.cjk }),
              ].map((label) => (
                <span
                  key={label}
                  className="rounded-[var(--radius-full)] px-2.5 py-1 text-[11px]"
                  style={{
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text-muted)',
                  }}
                >
                  {label}
                </span>
              ))}
            </div>
          ) : (
            <textarea
              value={output}
              readOnly
              placeholder={t('text.empty')}
              className="min-h-[200px] flex-1 resize-none bg-transparent px-3 py-2 text-[13px] leading-relaxed outline-none placeholder:opacity-50"
              style={{
                color: 'var(--color-text)',
                fontFamily: 'var(--font-mono)',
              }}
            />
          )}

          {error && (
            <div
              className="mx-3 mb-3 rounded-[var(--radius-sm)] px-2.5 py-2 text-[11px]"
              style={{
                backgroundColor: 'var(--color-error-soft)',
                color: 'var(--color-error)',
              }}
            >
              {error}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
