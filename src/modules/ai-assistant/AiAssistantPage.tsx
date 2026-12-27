import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  Copy,
  FileSpreadsheet,
  FileText,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Square,
} from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { useNavigation } from '../../store/useNavigation';
import { useModulePrefs } from '../../store/useModulePrefs';
import { REGISTRY } from '../../registry/registry';
import { sendHandoff } from '../../lib/handoff';
import { extractMarkdownTable, markdownToHtml } from '../../lib/markdown';
import { parseReply } from './actions';
import './ai.css';
import { listModels, streamChat, type AiMessage } from '../../lib/ai/client';
import { AI_DEFAULTS, useAiSettings } from '../../lib/ai/settings';

// src/modules/ai-assistant/AiAssistantPage.tsx
// Local-first AI chat. Ollama by default; any OpenAI-compatible endpoint as
// a fallback. The assistant knows the module catalogue and can point at a
// tool via a tiny <open module="…"/> tag, which the page turns into a
// button — that is the first step of "AI that drives the toolbox" without
// requiring every local model to support structured tool calls.

const PENDING_PROMPT_KEY = 'paperkit:ai:pending-prompt';
const CHAT_KEY = 'paperkit-ai-chat';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: string[];
  error?: boolean;
  /** True once streaming finished, so handoff buttons don't appear mid-answer. */
  done?: boolean;
}

const uid = () => Math.random().toString(36).slice(2, 10);

const QUICK_PROMPTS = ['ai.quick1', 'ai.quick2', 'ai.quick3', 'ai.quick4'];

export default function AiAssistantPage() {
  const { t } = useTranslation();
  const provider = useAiSettings((s) => s.provider);
  const baseUrl = useAiSettings((s) => s.baseUrl);
  const model = useAiSettings((s) => s.model);
  const apiKey = useAiSettings((s) => s.apiKey);
  const setProvider = useAiSettings((s) => s.setProvider);
  const setBaseUrl = useAiSettings((s) => s.setBaseUrl);
  const setModel = useAiSettings((s) => s.setModel);
  const setApiKey = useAiSettings((s) => s.setApiKey);
  const disabledModules = useModulePrefs((s) => s.disabled);
  const setActiveModule = useNavigation((s) => s.setActiveModule);

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const stored = localStorage.getItem(CHAT_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored) as ChatMessage[];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (m) =>
            m &&
            typeof m.id === 'string' &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string',
        )
        .slice(-60);
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // A prompt stashed by the command palette's "Ask AI" fallback arrives here.
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(PENDING_PROMPT_KEY);
      if (stored) {
        setInput(stored);
        sessionStorage.removeItem(PENDING_PROMPT_KEY);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    } catch {
      // sessionStorage may be unavailable.
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  // Keep the conversation across module switches and app restarts.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-60)));
      } catch {
        // storage may be unavailable
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [messages]);

  const catalogue = useMemo(
    () =>
      REGISTRY.entries
        .filter((m) => !disabledModules.includes(m.id))
        .map((m) => `- ${m.id}: ${m.title} — ${m.description ?? m.formats.join('/')}`)
        .join('\n'),
    [disabledModules],
  );

  const systemPrompt = useMemo(
    () =>
      [
        '你是 Paperkit 的 AI 助手，一个本地优先的全能工具箱里的智能入口。',
        'Paperkit 可以处理图片、视频、音频、PDF、文档、二维码等任务。',
        '当用户的问题适合用某个模块解决时，给出简洁的操作步骤，并在回答最后单独一行输出动作标签，最多 3 个，格式：<open module="模块id"/>。',
        '不要编造不存在的模块 id。回答用简体中文，直接、具体，不要空话。',
        '可用模块：',
        catalogue,
      ].join('\n'),
    [catalogue],
  );

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  };

  const newChat = () => {
    stop();
    setMessages([]);
    setError(null);
    try {
      localStorage.removeItem(CHAT_KEY);
    } catch {
      // storage may be unavailable
    }
  };

  const send = async (override?: string) => {
    const content = (override ?? input).trim();
    if (!content || busy) return;
    setInput('');
    setError(null);

    const userMsg: ChatMessage = { id: uid(), role: 'user', content };
    const replyId = uid();
    const history: AiMessage[] = [
      { role: 'system', content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content }) as AiMessage),
      { role: 'user', content },
    ];

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: replyId, role: 'assistant', content: '', actions: [] },
    ]);
    setBusy(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamChat({
        provider,
        baseUrl,
        model,
        apiKey,
        messages: history,
        signal: ctrl.signal,
        onToken: (token) =>
          setMessages((prev) =>
            prev.map((m) =>
              m.id === replyId ? { ...m, content: m.content + token } : m,
            ),
          ),
      });
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== replyId) return m;
          const parsed = parseReply(m.content);
          return {
            ...m,
            content: parsed.text,
            actions: parsed.moduleIds,
            done: true,
          };
        }),
      );
    } catch (err) {
      const aborted = ctrl.signal.aborted;
      const detail = err instanceof Error ? err.message : String(err);
      if (aborted) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === replyId && !m.content
              ? { ...m, content: t('ai.stopped'), error: true, done: true }
              : m,
          ),
        );
      } else {
        setError(detail);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === replyId && !m.content
              ? {
                  ...m,
                  content: t('ai.failed', { error: detail }),
                  error: true,
                  done: true,
                }
              : m,
          ),
        );
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setError(null);
    try {
      const list = await listModels(provider, baseUrl, apiKey);
      setModels(list);
      toast.success(
        t('ai.connected', { count: list.length, provider }),
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setError(
        t('ai.connectFailed', {
          error: detail,
          hint:
            provider === 'ollama'
              ? t('ai.ollamaHint')
              : t('ai.openaiHint'),
        }),
      );
    } finally {
      setTesting(false);
    }
  };

  const handoffToDocs = (message: ChatMessage) => {
    const ok = sendHandoff({
      kind: 'docs',
      title: t('docs.aiDraft'),
      html: markdownToHtml(message.content),
    });
    if (!ok) {
      toast.error(t('ai.handoffFailed'));
      return;
    }
    setActiveModule('docs');
    toast.success(t('ai.sentToDocs'));
  };

  const handoffToSheets = (rows: string[][]) => {
    const ok = sendHandoff({ kind: 'sheets', rows });
    if (!ok) {
      toast.error(t('ai.handoffFailed'));
      return;
    }
    setActiveModule('sheets');
    toast.success(t('ai.sentToSheets'));
  };

  const copyMessage = async (message: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
      toast.success(t('ai.copied'));
    } catch {
      toast.error(t('ai.copyFailed'));
    }
  };

  const empty = messages.length === 0;

  // Tool row under a finished assistant answer: module shortcuts, handoff to
  // Docs / Sheets (so the AI result becomes editable content instead of dead
  // text), and copy.
  const renderTools = (message: ChatMessage) => {
    if (message.role !== 'assistant' || !message.done || message.error) {
      return null;
    }
    if (!message.content.trim()) return null;
    const table = extractMarkdownTable(message.content);
    const actionButton =
      'flex items-center gap-1.5 rounded-[var(--radius-md)] px-2 py-1 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)]';
    return (
      <div
        className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t pt-2"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        {message.actions?.map((id) => {
          const mod = REGISTRY.byId[id];
          if (!mod) return null;
          const Icon = mod.icon;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveModule(id)}
              className={actionButton}
              style={{
                color: 'var(--color-accent)',
                backgroundColor: 'var(--color-accent-soft)',
              }}
            >
              <Icon size={13} />
              {mod.title}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => handoffToDocs(message)}
          className={actionButton}
          style={{ color: 'var(--color-text-muted)' }}
        >
          <FileText size={13} />
          {t('ai.sendToDocs')}
        </button>
        {table && (
          <button
            type="button"
            onClick={() => handoffToSheets(table)}
            className={actionButton}
            style={{ color: 'var(--color-text-muted)' }}
          >
            <FileSpreadsheet size={13} />
            {t('ai.sendToSheets')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void copyMessage(message)}
          className={`${actionButton} ml-auto`}
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Copy size={13} />
          {t('ai.copy')}
        </button>
      </div>
    );
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-[920px] flex-col px-8 py-6">
      {/* ===== Header ===== */}
      <header className="mb-4 flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Bot size={20} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[20px] font-semibold" style={{ color: 'var(--color-text)' }}>
              {t('modules.ai-assistant.title', 'AI 助手')}
            </h1>
            <span
              className="rounded px-1.5 py-0.5 text-[10px]"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text-subtle)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {provider} · {model || '—'}
            </span>
          </div>
          <p className="mt-1 text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
            {t('ai.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={newChat}
          disabled={empty}
          title={t('ai.newChat')}
          className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)] disabled:opacity-40"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <Plus size={14} />
          {t('ai.newChat')}
        </button>
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <Settings2 size={14} />
          {t('ai.modelSettings')}
          <ChevronDown
            size={12}
            className="transition-transform duration-150"
            style={{ transform: showSettings ? 'rotate(180deg)' : 'rotate(0deg)' }}
          />
        </button>
      </header>

      {/* ===== Settings ===== */}
      {showSettings && (
        <section
          className="mb-4 rounded-[var(--radius-lg)] border p-4"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                {t('ai.provider')}
              </span>
              <div
                className="flex items-center gap-0.5 rounded-[var(--radius-md)] p-0.5"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                {(['ollama', 'openai'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setProvider(p)}
                    className="rounded-[var(--radius-sm)] px-2.5 py-1 text-[12px]"
                    style={{
                      backgroundColor:
                        provider === p ? 'var(--color-surface)' : 'transparent',
                      color:
                        provider === p
                          ? 'var(--color-text)'
                          : 'var(--color-text-muted)',
                      boxShadow: provider === p ? 'var(--shadow-sm)' : undefined,
                    }}
                  >
                    {p === 'ollama' ? 'Ollama' : 'OpenAI 兼容'}
                  </button>
                ))}
              </div>
            </label>

            <label className="flex min-w-[220px] flex-1 flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                {t('ai.baseUrl')}
              </span>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={AI_DEFAULTS[provider].baseUrl}
                className="h-8 rounded-[var(--radius-md)] border px-2.5 text-[12px] outline-none"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
              />
            </label>

            <label className="flex w-[180px] flex-col gap-1">
              <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                {t('ai.model')}
              </span>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                list="paperkit-ai-models"
                placeholder={AI_DEFAULTS[provider].model}
                className="h-8 rounded-[var(--radius-md)] border px-2.5 text-[12px] outline-none"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
              />
              <datalist id="paperkit-ai-models">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>

            {provider === 'openai' && (
              <label className="flex min-w-[200px] flex-1 flex-col gap-1">
                <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {t('ai.apiKey')}
                </span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-…"
                  className="h-8 rounded-[var(--radius-md)] border px-2.5 text-[12px] outline-none"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: 'var(--color-surface-2)',
                    color: 'var(--color-text)',
                  }}
                />
              </label>
            )}

            <button
              type="button"
              onClick={testConnection}
              disabled={testing}
              className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 text-[12px] transition-colors hover:bg-[var(--color-hover)] disabled:opacity-60"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              <RefreshCw
                size={13}
                className={testing ? 'animate-spin' : undefined}
              />
              {t('ai.test')}
            </button>
          </div>
          <p className="mt-2 text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('ai.privacy')}
          </p>
        </section>
      )}

      {/* ===== Messages ===== */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto pr-1"
      >
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 pb-10 text-center">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--color-surface-2)' }}
            >
              <Sparkles size={22} style={{ color: 'var(--color-accent)' }} />
            </span>
            <div>
              <div className="text-[16px] font-semibold" style={{ color: 'var(--color-text)' }}>
                {t('ai.emptyTitle')}
              </div>
              <p className="mt-1 max-w-[420px] text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
                {t('ai.emptyHint')}
              </p>
            </div>
            <div className="flex max-w-[620px] flex-wrap justify-center gap-2">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void send(t(p))}
                  className="rounded-[var(--radius-full)] px-3 py-1.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-2)]"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    color: 'var(--color-text-muted)',
                    boxShadow: 'inset 0 0 0 1px var(--color-border-subtle)',
                  }}
                >
                  {t(p)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 pb-2">
            {messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.role === 'user'
                    ? 'ml-auto max-w-[78%] rounded-[var(--radius-lg)] px-3.5 py-2.5 text-[13px]'
                    : 'mr-auto max-w-[86%] rounded-[var(--radius-lg)] border px-3.5 py-3 text-[13px]'
                }
                style={
                  m.role === 'user'
                    ? {
                        backgroundColor: 'var(--color-accent-soft)',
                        color: 'var(--color-text)',
                        whiteSpace: 'pre-wrap',
                      }
                    : {
                        borderColor: m.error
                          ? 'var(--color-error)'
                          : 'var(--color-border-subtle)',
                        backgroundColor: 'var(--color-surface)',
                        color: m.error
                          ? 'var(--color-error)'
                          : 'var(--color-text)',
                      }
                }
              >
                {m.role === 'assistant' && m.done && !m.error ? (
                  <div
                    className="ai-markdown"
                    dangerouslySetInnerHTML={{
                      __html: markdownToHtml(m.content),
                    }}
                  />
                ) : (
                  m.content ||
                  (busy && m.role === 'assistant' ? '…' : '')
                )}
                {renderTools(m)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ===== Error banner ===== */}
      {error && (
        <div
          className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] px-3 py-2 text-[11px]"
          style={{
            backgroundColor: 'var(--color-error-soft)',
            color: 'var(--color-error)',
          }}
        >
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{error}</span>
        </div>
      )}

      {/* ===== Composer ===== */}
      <div className="mt-3">
        <div
          className="flex items-end gap-2 rounded-[var(--radius-lg)] border px-3 py-2"
          style={{
            borderColor: 'var(--color-border-strong)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                if (e.nativeEvent.isComposing) return;
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            placeholder={t('ai.placeholder')}
            className="max-h-[140px] min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[13px] outline-none placeholder:opacity-60"
            style={{ color: 'var(--color-text)' }}
          />
          {busy ? (
            <button
              type="button"
              onClick={stop}
              aria-label={t('ai.stop')}
              title={t('ai.stop')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
              style={{ color: 'var(--color-text-muted)' }}
            >
              <Square size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void send()}
              disabled={!input.trim()}
              aria-label={t('ai.send')}
              title={t('ai.send')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] transition-colors disabled:opacity-40"
              style={{
                backgroundColor: 'var(--color-accent)',
                color: 'var(--color-accent-contrast)',
              }}
            >
              <Send size={14} />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-center text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
          {t('ai.composerHint')}
        </p>
      </div>
    </div>
  );
}
