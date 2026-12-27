import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bold,
  Code2,
  Eraser,
  FileDown,
  FileText,
  FolderOpen,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Printer,
  Quote,
  Redo2,
  Sparkles,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { takeHandoff } from '../../lib/handoff';
import { saveBlob } from '../../lib/saveBlob';
import { exportDocx, exportHtml, importDocx, importText } from './docsIO';
import { sanitizeHtml } from './docModel';
import DocsAiPanel from './DocsAiPanel';
import './docs.css';

// src/modules/docs/DocsPage.tsx
// Lightweight Word-like document editor: contenteditable paper, formatting
// toolbar, .docx import/export, HTML export and print-to-PDF. No account, no
// ads, no cloud — the draft is autosaved locally.

const DRAFT_KEY = 'paperkit-docs-draft';

const countWords = (text: string): number => {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latin = text
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w)).length;
  return cjk + latin;
};

const safeFileName = (name: string): string =>
  (name || 'document').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);

interface ToolButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
}

function ToolButton({ label, onClick, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-150 hover:bg-[var(--color-hover)]"
      style={{ color: 'var(--color-text-muted)' }}
    >
      {children}
    </button>
  );
}

function Divider() {
  return (
    <span
      className="mx-1 h-4 w-px shrink-0"
      style={{ backgroundColor: 'var(--color-border-subtle)' }}
    />
  );
}

export default function DocsPage() {
  const { t } = useTranslation();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const saveTimer = useRef<number | null>(null);

  const [title, setTitle] = useState(() => t('docs.untitled'));
  const [words, setWords] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAi, setShowAi] = useState(false);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const html = editorRef.current?.innerHTML ?? '';
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ title, html }));
        setSavedAt(
          new Date().toLocaleTimeString(undefined, {
            hour: '2-digit',
            minute: '2-digit',
          }),
        );
      } catch {
        // storage may be unavailable
      }
    }, 600);
  }, [title]);

  const refreshCount = useCallback(() => {
    const text = editorRef.current?.innerText ?? '';
    setWords(countWords(text));
  }, []);

  const onChange = useCallback(() => {
    refreshCount();
    scheduleSave();
  }, [refreshCount, scheduleSave]);

  // Restore a pending AI handoff first, then the local draft.
  useEffect(() => {
    const handoff = takeHandoff('docs');
    if (handoff) {
      const html = sanitizeHtml(handoff.html);
      if (editorRef.current) editorRef.current.innerHTML = html;
      const nextTitle = handoff.title || t('docs.aiDraft');
      setTitle(nextTitle);
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: nextTitle, html }));
      } catch {
        // storage may be unavailable
      }
      refreshCount();
      toast.success(t('docs.received'));
      return;
    }
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw && editorRef.current) {
        const draft = JSON.parse(raw) as { title?: string; html?: string };
        if (draft.title) setTitle(draft.title);
        editorRef.current.innerHTML = draft.html ?? '';
      }
    } catch {
      // ignore malformed drafts
    }
    refreshCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    onChange();
  };

  const formatBlock = (tag: string) => exec('formatBlock', `<${tag}>`);

  const insertLink = () => {
    const url = window.prompt(t('docs.linkPrompt'), 'https://');
    if (url) exec('createLink', url);
  };

  // Insert a real table block. It stays editable in place and is written to
  // .docx as a native Word table (not flattened paragraphs).
  const insertTable = () => {
    const colsRaw = window.prompt(t('docs.tableCols'), '3');
    if (colsRaw === null) return;
    const rowsRaw = window.prompt(t('docs.tableRows'), '3');
    if (rowsRaw === null) return;
    const cols = Math.max(1, Math.min(10, Number(colsRaw) || 3));
    const rows = Math.max(1, Math.min(30, Number(rowsRaw) || 3));
    const header = `<tr>${Array.from(
      { length: cols },
      (_, i) => `<th>${t('docs.tableColumn', { index: i + 1 })}</th>`,
    ).join('')}</tr>`;
    const body = Array.from(
      { length: Math.max(0, rows - 1) },
      () =>
        `<tr>${Array.from({ length: cols }, () => '<td><br></td>').join('')}</tr>`,
    ).join('');
    editorRef.current?.focus();
    document.execCommand(
      'insertHTML',
      false,
      `<table><thead>${header}</thead><tbody>${body}</tbody></table><p><br></p>`,
    );
    onChange();
  };

  const openFile = async (file: File) => {
    setBusy(true);
    try {
      let html = '';
      if (/\.docx$/i.test(file.name)) html = await importDocx(file);
      else if (/\.html?$/i.test(file.name)) html = sanitizeHtml(await file.text());
      else html = importText(await file.text());
      if (editorRef.current) editorRef.current.innerHTML = html;
      const base = file.name.replace(/\.[^.]+$/, '');
      setTitle(base || t('docs.untitled'));
      onChange();
      toast.success(t('docs.imported'));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      toast.error(t('docs.importFailed', { error: detail }), 6000);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const exportAs = async (kind: 'docx' | 'html') => {
    const editor = editorRef.current;
    if (!editor) return;
    try {
      const blob =
        kind === 'docx'
          ? await exportDocx(editor, title)
          : exportHtml(editor, title);
      await saveBlob(blob, `${safeFileName(title)}.${kind}`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      toast.error(t('docs.exportFailed', { error: detail }), 6000);
    }
  };

  const modifiedLabel = useMemo(
    () => t('docs.words', { count: words }),
    [t, words],
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ===== Header ===== */}
      <header
        className="docs-header flex shrink-0 items-center gap-3 border-b px-6 py-3"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <FileText size={17} color="var(--color-accent)" />
        </span>
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            scheduleSave();
          }}
          placeholder={t('docs.titlePlaceholder')}
          className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none"
          style={{ color: 'var(--color-text)' }}
        />
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowAi((v) => !v)}
            title={t('docs.aiTools')}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
            style={{
              color: showAi ? 'var(--color-accent)' : 'var(--color-text-muted)',
              backgroundColor: showAi ? 'var(--color-accent-soft)' : undefined,
            }}
          >
            <Sparkles size={14} />
            AI
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)] disabled:opacity-60"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <FolderOpen size={14} />
            {t('docs.open')}
          </button>
          <button
            type="button"
            onClick={() => void exportAs('html')}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <FileDown size={14} />
            HTML
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            title={t('docs.print')}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150 hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Printer size={14} />
          </button>
          <button
            type="button"
            onClick={() => void exportAs('docx')}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-3 text-[12px] font-medium transition-colors duration-150"
            style={{
              backgroundColor: 'var(--color-accent)',
              color: 'var(--color-accent-contrast)',
            }}
          >
            <FileDown size={14} />
            {t('docs.saveDocx')}
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".docx,.html,.htm,.md,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void openFile(f);
          }}
        />
      </header>

      {showAi && (
        <DocsAiPanel editorRef={editorRef} onChanged={onChange} />
      )}

      {/* ===== Toolbar ===== */}
      <div
        className="docs-toolbar flex shrink-0 items-center gap-0.5 overflow-x-auto border-b px-4 py-1"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <ToolButton label={t('docs.undo')} onClick={() => exec('undo')}>
          <Undo2 size={14} />
        </ToolButton>
        <ToolButton label={t('docs.redo')} onClick={() => exec('redo')}>
          <Redo2 size={14} />
        </ToolButton>
        <Divider />
        <ToolButton label="H1" onClick={() => formatBlock('h1')}>
          <Heading1 size={15} />
        </ToolButton>
        <ToolButton label="H2" onClick={() => formatBlock('h2')}>
          <Heading2 size={15} />
        </ToolButton>
        <ToolButton label={t('docs.paragraph')} onClick={() => formatBlock('p')}>
          <span className="text-[11px] font-semibold">P</span>
        </ToolButton>
        <Divider />
        <ToolButton label={t('docs.bold')} onClick={() => exec('bold')}>
          <Bold size={14} />
        </ToolButton>
        <ToolButton label={t('docs.italic')} onClick={() => exec('italic')}>
          <Italic size={14} />
        </ToolButton>
        <ToolButton label={t('docs.underline')} onClick={() => exec('underline')}>
          <Underline size={14} />
        </ToolButton>
        <ToolButton
          label={t('docs.strike')}
          onClick={() => exec('strikeThrough')}
        >
          <Strikethrough size={14} />
        </ToolButton>
        <Divider />
        <ToolButton label={t('docs.bullet')} onClick={() => exec('insertUnorderedList')}>
          <List size={14} />
        </ToolButton>
        <ToolButton label={t('docs.numbered')} onClick={() => exec('insertOrderedList')}>
          <ListOrdered size={14} />
        </ToolButton>
        <ToolButton label={t('docs.insertTable')} onClick={insertTable}>
          <Table2 size={14} />
        </ToolButton>
        <ToolButton label={t('docs.quote')} onClick={() => formatBlock('blockquote')}>
          <Quote size={14} />
        </ToolButton>
        <ToolButton label={t('docs.code')} onClick={() => formatBlock('pre')}>
          <Code2 size={14} />
        </ToolButton>
        <Divider />
        <ToolButton label={t('docs.link')} onClick={insertLink}>
          <Link2 size={14} />
        </ToolButton>
        <ToolButton label={t('docs.clearFormat')} onClick={() => exec('removeFormat')}>
          <Eraser size={14} />
        </ToolButton>
      </div>

      {/* ===== Paper ===== */}
      <div
        className="min-h-0 flex-1 overflow-y-auto px-6 py-8"
        style={{ backgroundColor: 'var(--color-bg)' }}
      >
        <div
          className="docs-paper docs-print-area mx-auto w-full max-w-[820px] rounded-[var(--radius-lg)] border px-12 py-12"
          style={{
            borderColor: 'var(--color-border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div
            ref={editorRef}
            className="docs-editor"
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            data-placeholder={t('docs.placeholder')}
            onInput={onChange}
            onBlur={() => scheduleSave()}
            onPaste={(e) => {
              const html = e.clipboardData.getData('text/html');
              if (html) {
                e.preventDefault();
                document.execCommand('insertHTML', false, sanitizeHtml(html));
                onChange();
              }
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void exportAs('docx');
              }
            }}
          />
        </div>
      </div>

      {/* ===== Status ===== */}
      <footer
        className="docs-status flex shrink-0 items-center justify-between border-t px-6 py-2 text-[11px]"
        style={{
          borderColor: 'var(--color-border-subtle)',
          color: 'var(--color-text-subtle)',
        }}
      >
        <span>{modifiedLabel}</span>
        <span>
          {savedAt
            ? t('docs.savedAt', { time: savedAt })
            : t('docs.localOnly')}
        </span>
      </footer>
    </div>
  );
}
