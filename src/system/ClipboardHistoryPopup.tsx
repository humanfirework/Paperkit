import { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clipboard, CornerDownLeft, Search, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useClipboardHistory, writeClipboard } from './clipboardHistory';
import { toast } from '../components/ui';

// src/system/ClipboardHistoryPopup.tsx
// Bottom-right glass popup that surfaces the clipboard history maintained by
// `system::ClipboardHistory` on the Rust side. Opened globally via
// Ctrl/Cmd+Shift+V (registered in `useClipboardHistoryHotkey`).
//
// Layout: search box → scrollable entry list → status bar (count + clear).
// Keyboard: ↑/↓ move, Enter copies + closes, Esc closes, Ctrl+L focuses search.

const MAX_VISIBLE_CHARS = 240;
const MAX_ENTRIES_RENDERED = 200;

const formatTimestamp = (ms: number): string => {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `${hh}:${mm}`;
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  return `${M}-${D} ${hh}:${mm}`;
};

const truncate = (s: string): string => {
  const cleaned = s.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= MAX_VISIBLE_CHARS) return cleaned;
  return cleaned.slice(0, MAX_VISIBLE_CHARS) + '…';
};

const ClipboardHistoryPopup = () => {
  const isOpen = useClipboardHistory((s) => s.isOpen);
  const query = useClipboardHistory((s) => s.query);
  const activeIndex = useClipboardHistory((s) => s.activeIndex);
  const loading = useClipboardHistory((s) => s.loading);
  const setQuery = useClipboardHistory((s) => s.setQuery);
  const setActiveIndex = useClipboardHistory((s) => s.setActiveIndex);
  const moveActive = useClipboardHistory((s) => s.moveActive);
  const close = useClipboardHistory((s) => s.close);
  const clear = useClipboardHistory((s) => s.clear);
  const refresh = useClipboardHistory((s) => s.refresh);
  const allEntries = useClipboardHistory((s) => s.entries);
  const { t } = useTranslation();

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Filter locally — entries are short text, no need to re-invoke Rust.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.slice(0, MAX_ENTRIES_RENDERED);
    return allEntries
      .filter((e) => e.text.toLowerCase().includes(q))
      .slice(0, MAX_ENTRIES_RENDERED);
  }, [allEntries, query]);

  // Autofocus the search input on open.
  useEffect(() => {
    if (!isOpen) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [isOpen]);

  // Refresh on open + whenever the popup regains focus.
  useEffect(() => {
    if (!isOpen) return;
    void refresh();
  }, [isOpen, refresh]);

  // Scroll the active row into view.
  useEffect(() => {
    if (!isOpen) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-clip-index="${activeIndex}"]`,
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  // Keyboard handling while open.
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      // Ignore shortcuts that originate inside the search input unless they
      // are navigation keys.
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveActive(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveActive(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = filtered[activeIndex];
        if (item) {
          void (async () => {
            const ok = await writeClipboard(item.text);
            if (ok) {
              toast.success(t('clipboardHistory.copied', { defaultValue: 'Copied' }));
            } else {
              toast.error(t('clipboardHistory.copyFailed', { defaultValue: 'Copy failed' }));
            }
            close();
          })();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, activeIndex, filtered, moveActive, close, t]);

  const handleCopy = async (text: string) => {
    const ok = await writeClipboard(text);
    if (ok) {
      toast.success(t('clipboardHistory.copied', { defaultValue: 'Copied' }));
    } else {
      toast.error(t('clipboardHistory.copyFailed', { defaultValue: 'Copy failed' }));
    }
    close();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[9300] flex items-end justify-end p-4 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={close}
        >
          <motion.div
            className="flex w-full max-w-md flex-col overflow-hidden rounded-[var(--radius-xl)] border shadow-[var(--shadow-lg)] glass-strong"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
              maxHeight: '70vh',
            }}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="flex items-center gap-2 border-b px-3 py-2.5"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <Clipboard size={14} style={{ color: 'var(--color-accent)' }} />
              <span
                className="text-[13px] font-semibold"
                style={{ color: 'var(--color-text)' }}
              >
                {t('clipboardHistory.title', { defaultValue: 'Clipboard History' })}
              </span>
              <span
                className="ml-auto text-[10px] uppercase tracking-wider"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                {filtered.length}/{allEntries.length}
              </span>
              <button
                type="button"
                onClick={close}
                aria-label={t('common.close', { defaultValue: 'Close' })}
                className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-2)]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <X size={13} />
              </button>
            </div>

            {/* Search */}
            <div
              className="flex items-center gap-2 border-b px-3 py-2"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <Search size={13} style={{ color: 'var(--color-text-subtle)' }} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('clipboardHistory.searchPlaceholder', {
                  defaultValue: 'Search clipboard…',
                })}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:opacity-50"
                style={{ color: 'var(--color-text)' }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t('common.clear', { defaultValue: 'Clear' })}
                  className="flex h-5 w-5 items-center justify-center rounded transition-colors hover:bg-[var(--color-surface-2)]"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X size={11} />
                </button>
              )}
            </div>

            {/* List */}
            <div ref={listRef} className="flex-1 overflow-y-auto p-1.5">
              {loading && allEntries.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center text-[12px]"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  <Clipboard size={20} />
                  <div>{t('clipboardHistory.loading', { defaultValue: 'Loading…' })}</div>
                </div>
              ) : filtered.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center text-[12px]"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  <Clipboard size={20} />
                  <div>
                    {query
                      ? t('clipboardHistory.noMatches', { defaultValue: 'No matches' })
                      : t('clipboardHistory.empty', {
                          defaultValue: 'Clipboard history is empty',
                        })}
                  </div>
                </div>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {filtered.map((entry, i) => {
                    const isActive = i === activeIndex;
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          data-clip-index={i}
                          onMouseEnter={() => setActiveIndex(i)}
                          onClick={() => void handleCopy(entry.text)}
                          className="group relative flex w-full items-start gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors"
                          style={{
                            backgroundColor: isActive
                              ? 'var(--color-accent-soft)'
                              : 'transparent',
                          }}
                        >
                          {isActive && (
                            <span
                              className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full"
                              style={{ backgroundColor: 'var(--color-accent)' }}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className="line-clamp-3 break-words text-[12px] leading-snug"
                              style={{ color: 'var(--color-text)' }}
                            >
                              {truncate(entry.text)}
                            </div>
                            <div
                              className="mt-1 text-[10px]"
                              style={{ color: 'var(--color-text-subtle)' }}
                            >
                              {formatTimestamp(entry.timestamp_ms)} · {entry.text.length} chars
                            </div>
                          </div>
                          {isActive && (
                            <CornerDownLeft
                              size={11}
                              className="mt-1 shrink-0"
                              style={{ color: 'var(--color-text-subtle)' }}
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Status bar */}
            <div
              className="flex items-center gap-2 border-t px-3 py-2 text-[10px]"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text-subtle)',
              }}
            >
              <span>↑↓ {t('clipboardHistory.navigate', { defaultValue: 'navigate' })}</span>
              <span>·</span>
              <span>⏎ {t('clipboardHistory.copy', { defaultValue: 'copy' })}</span>
              <span>·</span>
              <span>Esc {t('common.close', { defaultValue: 'close' })}</span>
              <button
                type="button"
                onClick={() => void clear()}
                disabled={allEntries.length === 0}
                className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors enabled:hover:bg-[var(--color-surface-2)] disabled:opacity-40"
                style={{ color: 'var(--color-text-muted)' }}
                title={t('clipboardHistory.clearAll', { defaultValue: 'Clear all' })}
              >
                <Trash2 size={10} />
                {t('clipboardHistory.clearAll', { defaultValue: 'Clear' })}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ClipboardHistoryPopup;
