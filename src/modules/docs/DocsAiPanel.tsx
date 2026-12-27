import { useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Sparkles, Square } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useNavigation } from '../../store/useNavigation';
import { streamChat } from '../../lib/ai/client';
import { useAiSettings } from '../../lib/ai/settings';
import { markdownToHtml } from '../../lib/markdown';

// src/modules/docs/DocsAiPanel.tsx
// Small AI toolbar for the Docs editor: polish the selection, continue at the
// cursor, or append a summary. Uses the same local-first provider settings as
// the AI assistant, so no extra configuration or account is required.

type Mode = 'polish' | 'continue' | 'summarize';

const SYSTEM_PROMPTS: Record<Mode, string> = {
  polish:
    '你是中文文字编辑。润色用户提供的文字：保持原意与事实，改善表达、语法与流畅度。只输出润色后的文字，不要解释，不要加引号。',
  continue:
    '你是写作助手。根据用户提供的文档内容，自然地续写 1-3 段。只输出续写内容，使用与原文一致的语言与语气。',
  summarize:
    '你是文档助手。为用户提供的文档写一份简洁摘要，可使用 Markdown 列表或短段落。只输出摘要本身。',
};

interface DocsAiPanelProps {
  editorRef: RefObject<HTMLDivElement | null>;
  onChanged: () => void;
}

export default function DocsAiPanel({
  editorRef,
  onChanged,
}: DocsAiPanelProps) {
  const { t } = useTranslation();
  const provider = useAiSettings((s) => s.provider);
  const baseUrl = useAiSettings((s) => s.baseUrl);
  const model = useAiSettings((s) => s.model);
  const apiKey = useAiSettings((s) => s.apiKey);
  const setActiveModule = useNavigation((s) => s.setActiveModule);

  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const rangeRef = useRef<Range | null>(null);

  const captureSelection = (): { text: string; range: Range | null } => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (
      editor &&
      selection &&
      selection.rangeCount > 0 &&
      selection.anchorNode &&
      editor.contains(selection.anchorNode)
    ) {
      return {
        text: selection.toString(),
        range: selection.getRangeAt(0).cloneRange(),
      };
    }
    return { text: '', range: null };
  };

  const placeCaretAtEnd = (editor: HTMLElement) => {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const restoreRange = (editor: HTMLElement): boolean => {
    const range = rangeRef.current;
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      return false;
    }
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return true;
  };

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMode(null);
  };

  const run = async (next: Mode) => {
    const editor = editorRef.current;
    if (!editor || busy) return;

    const { text: selected, range } = captureSelection();
    if (next === 'polish' && !selected.trim()) {
      toast.info(t('docs.aiNeedsSelection'));
      return;
    }

    const fullText = editor.innerText ?? '';
    if (!fullText.trim()) {
      toast.info(t('docs.aiNeedsText'));
      return;
    }

    rangeRef.current = range;
    const source =
      next === 'polish' ? selected.slice(0, 6000) : fullText.slice(-6000);

    setBusy(true);
    setMode(next);
    setPreview('');
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;
    let result = '';
    try {
      await streamChat({
        provider,
        baseUrl,
        model,
        apiKey,
        signal: controller.signal,
        messages: [
          { role: 'system', content: SYSTEM_PROMPTS[next] },
          { role: 'user', content: source },
        ],
        onToken: (token) => {
          result += token;
          setPreview(result);
        },
      });

      const text = result.trim();
      if (!text) throw new Error(t('docs.aiEmpty'));

      editor.focus();
      if (next === 'polish') {
        if (restoreRange(editor)) {
          document.execCommand('insertText', false, text);
        } else {
          placeCaretAtEnd(editor);
          document.execCommand('insertText', false, text);
        }
      } else if (next === 'continue') {
        if (!restoreRange(editor)) placeCaretAtEnd(editor);
        // Insert after the cursor instead of replacing a selection.
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          selection.getRangeAt(0).collapse(false);
        }
        document.execCommand('insertHTML', false, markdownToHtml(text));
      } else {
        placeCaretAtEnd(editor);
        document.execCommand(
          'insertHTML',
          false,
          `${markdownToHtml(`## ${t('docs.aiSummaryHeading')}\n\n${text}`)}<p><br></p>`,
        );
      }

      onChanged();
      toast.success(t('docs.aiApplied'));
      setPreview('');
      setMode(null);
    } catch (err) {
      if (controller.signal.aborted) {
        // User stopped: leave the document untouched.
      } else {
        const detail = err instanceof Error ? err.message : String(err);
        setError(detail);
        toast.error(t('docs.aiFailed', { error: detail }), 7000);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const actionButton =
    'flex h-7 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-[11px] transition-colors hover:bg-[var(--color-hover)] disabled:opacity-40';

  return (
    <div
      className="flex shrink-0 flex-col gap-1.5 border-b px-4 py-2"
      style={{ borderColor: 'var(--color-border-subtle)' }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="flex items-center gap-1 text-[11px] font-medium"
          style={{ color: 'var(--color-accent)' }}
        >
          <Sparkles size={12} />
          {t('docs.aiTools')}
        </span>
        <button
          type="button"
          onClick={() => void run('polish')}
          disabled={busy}
          className={actionButton}
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('docs.aiPolish')}
        </button>
        <button
          type="button"
          onClick={() => void run('continue')}
          disabled={busy}
          className={actionButton}
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('docs.aiContinue')}
        </button>
        <button
          type="button"
          onClick={() => void run('summarize')}
          disabled={busy}
          className={actionButton}
          style={{ color: 'var(--color-text-muted)' }}
        >
          {t('docs.aiSummarize')}
        </button>
        {busy && (
          <button
            type="button"
            onClick={stop}
            className={actionButton}
            style={{ color: 'var(--color-error)' }}
          >
            <Square size={11} />
            {t('docs.aiStop')}
          </button>
        )}
        <span
          className="ml-auto text-[10px]"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {provider} · {model || '—'}
        </span>
      </div>

      {busy && (
        <div
          className="max-h-32 overflow-y-auto rounded-[var(--radius-sm)] px-2 py-1.5 text-[11px] leading-relaxed"
          style={{
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text-muted)',
          }}
        >
          {preview || t('docs.aiWorking', { mode: mode ? t(`docs.aiMode.${mode}`) : '' })}
        </div>
      )}

      {error && (
        <div
          className="flex items-start gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--color-error-soft)',
            color: 'var(--color-error)',
          }}
        >
          <AlertCircle size={12} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button
            type="button"
            onClick={() => setActiveModule('ai-assistant')}
            className="shrink-0 underline"
          >
            {t('docs.aiOpenSettings')}
          </button>
        </div>
      )}

      <p className="text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
        {t('docs.aiHint')}
      </p>
    </div>
  );
}
