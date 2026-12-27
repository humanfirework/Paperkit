import { useDeferredValue, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ChevronRight,
  Command,
  CornerDownLeft,
  CornerDownRight,
  History,
  Search,
  ArrowRight as TabIcon,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCommandPalette } from './useCommandPalette';
import type { CommandGroup, CommandMatch } from './types';

// src/command-palette/CommandPalette.tsx
// Launcher overlay — full-screen backdrop with a centered glass card. Beyond
// the basic query → match → execute flow, this surface now ships:
//   • Virtualised result list (@tanstack/react-virtual) so 500 matches render
//     as fast as 10 — only visible rows are in the DOM.
//   • A footer status bar (match count + cursor position + shortcut hints)
//   • A Tab-key Action Panel for secondary actions on the highlighted match
//   • Query history navigation (Ctrl+↑ / Ctrl+↓)
//   • Page jump (PageUp / PageDown) + edge jump (Home / End)
//   • Group badge + tech accent line on the active row
// All state lives in `useCommandPalette`; this component owns only keyboard
// routing, virtualisation wiring, and DOM focus management.

const GROUP_LABEL_KEY: Record<CommandGroup, string> = {
  inline: 'commandPalette.groupInline',
  quicklink: 'commandPalette.groupQuicklink',
  module: 'commandPalette.groupModule',
  recent: 'commandPalette.groupRecent',
  settings: 'commandPalette.groupSettings',
  player: 'commandPalette.groupPlayer',
  action: 'commandPalette.groupAction',
};

// Display order in the palette: inline results (calculator, UUID…) appear
// first, then user-defined Quicklinks, then modules, recents, settings, etc.
const GROUP_ORDER: CommandGroup[] = [
  'inline',
  'quicklink',
  'module',
  'recent',
  'settings',
  'player',
  'action',
];

interface GroupedMatches {
  group: CommandGroup;
  items: { match: CommandMatch; index: number }[];
}

/** Group matches (already in scored order) preserving their original index. */
const groupMatches = (matches: CommandMatch[]): GroupedMatches[] => {
  const buckets = new Map<CommandGroup, { match: CommandMatch; index: number }[]>();
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const arr = buckets.get(m.group) ?? [];
    arr.push({ match: m, index: i });
    buckets.set(m.group, arr);
  }
  return GROUP_ORDER.filter((g) => buckets.has(g)).map((g) => ({
    group: g,
    items: buckets.get(g)!,
  }));
};

// Virtualised list rows: either a group header or a match row.
type FlatRow =
  | { kind: 'header'; group: CommandGroup; count: number; rowKey: string }
  | {
      kind: 'match';
      match: CommandMatch;
      /** Index into the flat `matches` array — drives activeIndex. */
      matchIndex: number;
      rowKey: string;
    };

interface KbdProps {
  children: ReactNode;
}

const Kbd = ({ children }: KbdProps) => (
  <span
    className="inline-flex h-5 min-w-[20px] items-center justify-center rounded border px-1.5 text-[10px] font-medium"
    style={{
      borderColor: 'var(--color-border)',
      backgroundColor: 'var(--color-surface-2)',
      color: 'var(--color-text-muted)',
      fontFamily: 'var(--font-mono)',
      letterSpacing: 'var(--tracking-mono)',
    }}
  >
    {children}
  </span>
);

export default function CommandPalette() {
  const isOpen = useCommandPalette((s) => s.isOpen);
  const query = useCommandPalette((s) => s.query);
  const activeIndex = useCommandPalette((s) => s.activeIndex);
  const matches = useCommandPalette((s) => s.matches);
  const actionPanel = useCommandPalette((s) => s.actionPanel);
  const setQuery = useCommandPalette((s) => s.setQuery);
  const refreshMatches = useCommandPalette((s) => s.refreshMatches);
  const moveActive = useCommandPalette((s) => s.moveActive);
  const movePage = useCommandPalette((s) => s.movePage);
  const jumpToEdge = useCommandPalette((s) => s.jumpToEdge);
  const setActiveIndex = useCommandPalette((s) => s.setActiveIndex);
  const executeActive = useCommandPalette((s) => s.executeActive);
  const openActionPanel = useCommandPalette((s) => s.openActionPanel);
  const closeActionPanel = useCommandPalette((s) => s.closeActionPanel);
  const moveActionPanel = useCommandPalette((s) => s.moveActionPanel);
  const executeActionPanel = useCommandPalette((s) => s.executeActionPanel);
  const navigateHistory = useCommandPalette((s) => s.navigateHistory);
  const close = useCommandPalette((s) => s.close);
  const { t } = useTranslation();

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Autofocus the input on open.
  useEffect(() => {
    if (!isOpen) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [isOpen]);

  // React 19 concurrent rendering: defer the match computation so typing
  // stays at 60fps even with 500+ commands + pinyin-aware fuzzy matching.
  // `query` updates the input synchronously; `deferredQuery` lags behind
  // until React has spare time to recompute matches. The effect then
  // pushes the recomputed matches back into the store so keyboard actions
  // (moveActive / executeActive) read consistent state.
  const deferredQuery = useDeferredValue(query);
  useEffect(() => {
    refreshMatches(deferredQuery);
  }, [deferredQuery, refreshMatches]);

  const grouped = useMemo(() => groupMatches(matches), [matches]);

  // Flatten grouped matches into a 1-D row stream the virtualizer can render.
  // Headers contribute 0 to `matchIndex`; matches carry the flat `matches`
  // array index so keyboard navigation (activeIndex) keeps working.
  const flatRows = useMemo<FlatRow[]>(() => {
    const rows: FlatRow[] = [];
    for (const g of grouped) {
      rows.push({
        kind: 'header',
        group: g.group,
        count: g.items.length,
        rowKey: `h:${g.group}`,
      });
      for (const { match, index } of g.items) {
        rows.push({
          kind: 'match',
          match,
          matchIndex: index,
          rowKey: `m:${match.id}:${index}`,
        });
      }
    }
    return rows;
  }, [grouped]);

  const virtualizer = useVirtualizer({
    count: flatRows.length,
    getScrollElement: () => listRef.current,
    estimateSize: (i) => (flatRows[i]?.kind === 'header' ? 26 : 40),
    overscan: 8,
  });

  // Scroll the active match into view whenever activeIndex changes. We map
  // the flat `matches` index to its row index in `flatRows` then ask the
  // virtualizer to bring it into view.
  useEffect(() => {
    if (!isOpen) return;
    const rowIdx = flatRows.findIndex(
      (r) => r.kind === 'match' && r.matchIndex === activeIndex,
    );
    if (rowIdx >= 0) virtualizer.scrollToIndex(rowIdx, { align: 'auto' });
  }, [activeIndex, flatRows, isOpen, virtualizer]);

  // Keyboard navigation while the palette is open.
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      // When the Action Panel is open, navigation targets it.
      if (actionPanel) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          moveActionPanel(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          moveActionPanel(-1);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          executeActionPanel();
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          // Shift+Tab and plain Tab both close the panel; Escape also closes.
          if (e.key === 'Tab' && e.shiftKey) e.preventDefault();
          if (e.key === 'Escape') e.preventDefault();
          closeActionPanel();
        } else if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
          // ⌘/Ctrl+1-9 directly executes the Nth secondary action in the
          // Action Panel — mirrors the top-level ⌘1-9 behaviour but scoped
          // to the panel so power users can fire common operations
          // (copy path / reveal / open settings) without arrow-keying.
          e.preventDefault();
          const idx = parseInt(e.key, 10) - 1;
          if (idx < actionPanel.actions.length) {
            useCommandPalette.setState((s) =>
              s.actionPanel
                ? { actionPanel: { ...s.actionPanel, activeIndex: idx } }
                : s,
            );
            executeActionPanel();
          }
        }
        return;
      }

      // Ctrl+↑ / Ctrl+↓ walk query history.
      if (e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        navigateHistory(e.key === 'ArrowUp' ? 'back' : 'forward');
        return;
      }

      // Ctrl+P / Ctrl+N behave like ↑ / ↓ in many terminals.
      if (e.ctrlKey && (e.key === 'p' || e.key === 'n')) {
        e.preventDefault();
        moveActive(e.key === 'n' ? 1 : -1);
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveActive(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveActive(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        executeActive();
      } else if (e.key === 'Tab') {
        // Open the Action Panel on plain Tab; Shift+Tab is ignored.
        if (e.shiftKey) return;
        e.preventDefault();
        openActionPanel();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpToEdge('first');
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpToEdge('last');
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        movePage(1);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        movePage(-1);
      } else if ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key)) {
        // ⌘1-9 (macOS) / Ctrl+1-9 (Win/Linux): execute the Nth match
        // directly — mirrors uTools / Raycast / browser tab switching.
        // Active row highlights briefly before the palette closes so the
        // user gets visual confirmation of which item ran.
        e.preventDefault();
        const idx = parseInt(e.key, 10) - 1;
        const match = matches[idx];
        if (match) {
          setActiveIndex(idx);
          executeActive();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    isOpen,
    actionPanel,
    matches,
    moveActive,
    movePage,
    jumpToEdge,
    setActiveIndex,
    executeActive,
    openActionPanel,
    closeActionPanel,
    moveActionPanel,
    executeActionPanel,
    navigateHistory,
    close,
  ]);

  const activeMatch = matches[activeIndex];
  const matchCount = matches.length;
  const cursorPos = matchCount > 0 ? `${activeIndex + 1}/${matchCount}` : '0/0';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[9000] flex items-start justify-center px-4 pt-[12vh]"
          style={{
            backgroundColor: 'rgba(10, 10, 9, 0.34)',
            backdropFilter: 'blur(10px) saturate(120%)',
            WebkitBackdropFilter: 'blur(10px) saturate(120%)',
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={close}
        >
          <motion.div
            className="relative w-full max-w-[640px] overflow-hidden rounded-[var(--radius-xl)] border shadow-[var(--shadow-xl)]"
            style={{
              borderColor: 'var(--color-border-strong)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
            }}
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.7 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* ===== Input row ===== */}
            <div
              className="relative flex h-[52px] items-center gap-2.5 border-b px-4"
              style={{ borderColor: 'var(--color-border-subtle)' }}
            >
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
                style={{ backgroundColor: 'var(--color-surface-2)' }}
              >
                <Search
                  size={15}
                  style={{
                    color:
                      query.length > 0
                        ? 'var(--color-accent)'
                        : 'var(--color-text-subtle)',
                  }}
                />
              </span>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('commandPalette.placeholder')}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:opacity-50"
                style={{ color: 'var(--color-text)' }}
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={t('common.clear')}
                  className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* ===== Results (virtualised via @tanstack/react-virtual) ===== */}
            <div className="relative">
              <div
                ref={listRef}
                className="max-h-[50vh] overflow-y-auto p-2"
              >
                {matches.length === 0 ? (
                  <div
                    className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center"
                    style={{ color: 'var(--color-text-subtle)' }}
                  >
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-full"
                      style={{ backgroundColor: 'var(--color-surface-2)' }}
                    >
                      <Search size={20} style={{ color: 'var(--color-text-subtle)' }} />
                    </div>
                    <div
                      className="text-[13px] font-medium"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      {t('commandPalette.noResults')}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      height: virtualizer.getTotalSize(),
                      position: 'relative',
                      width: '100%',
                    }}
                  >
                    {virtualizer.getVirtualItems().map((vi) => {
                      const row = flatRows[vi.index];
                      if (!row) return null;
                      return (
                        <div
                          key={vi.key}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            transform: `translateY(${vi.start}px)`,
                          }}
                        >
                          {row.kind === 'header' ? (
                            <div className="flex items-center justify-between px-2.5 py-1.5">
                              <span
                                className="text-[10px] font-semibold uppercase"
                                style={{
                                  color: 'var(--color-text-subtle)',
                                  letterSpacing: 'var(--tracking-caps)',
                                }}
                              >
                                {t(GROUP_LABEL_KEY[row.group])}
                              </span>
                              <span
                                className="text-[10px] tnum"
                                style={{
                                  color: 'var(--color-text-subtle)',
                                  fontFamily: 'var(--font-mono)',
                                }}
                              >
                                {row.count}
                              </span>
                            </div>
                          ) : (
                            (() => {
                              const match = row.match;
                              const index = row.matchIndex;
                              const Icon = match.icon;
                              const isActive = index === activeIndex;
                              const hasActions =
                                (match.actions?.length ?? 0) > 0;
                              return (
                                <button
                                  type="button"
                                  data-cmd-index={index}
                                  onMouseEnter={() => setActiveIndex(index)}
                                  onClick={() => {
                                    setActiveIndex(index);
                                    executeActive();
                                  }}
                                  className="relative flex w-full items-center gap-2.5 rounded-[var(--radius-md)] px-2 py-1.5 text-left transition-colors duration-100"
                                  style={{
                                    backgroundColor: isActive
                                      ? 'var(--color-active)'
                                      : 'transparent',
                                    color: isActive
                                      ? 'var(--color-text)'
                                      : 'var(--color-text-muted)',
                                  }}
                                >
                                  {Icon && (
                                    <span
                                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
                                      style={{
                                        backgroundColor: 'var(--color-surface-2)',
                                      }}
                                    >
                                      <Icon
                                        size={15}
                                        style={{
                                          color: isActive
                                            ? 'var(--color-accent)'
                                            : 'var(--color-text-subtle)',
                                        }}
                                      />
                                    </span>
                                  )}
                                  <span
                                    className="min-w-0 flex-1 truncate text-[13px]"
                                    style={{
                                      color: 'var(--color-text)',
                                      fontWeight: isActive ? 500 : 400,
                                    }}
                                  >
                                    {match.label}
                                  </span>
                                  {match.hint && (
                                    <span
                                      className="shrink-0 max-w-[40%] truncate text-[11px]"
                                      style={{
                                        color: 'var(--color-text-subtle)',
                                      }}
                                    >
                                      {match.hint}
                                    </span>
                                  )}
                                  {isActive && (
                                    <span className="flex shrink-0 items-center gap-1">
                                      {hasActions && (
                                        <span
                                          className="flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px]"
                                          style={{
                                            color: 'var(--color-text-subtle)',
                                            backgroundColor:
                                              'var(--color-surface-2)',
                                          }}
                                        >
                                          <TabIcon size={10} />
                                        </span>
                                      )}
                                      <CornerDownLeft
                                        size={13}
                                        style={{
                                          color: 'var(--color-text-subtle)',
                                        }}
                                      />
                                    </span>
                                  )}
                                </button>
                              );
                            })()
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ===== Action Panel (Tab) ===== */}
              <AnimatePresence>
                {actionPanel && activeMatch && (
                  <motion.div
                    className="absolute inset-0 flex flex-col"
                    style={{
                      backgroundColor: 'var(--color-surface)',
                      backdropFilter: 'blur(16px)',
                      WebkitBackdropFilter: 'blur(16px)',
                    }}
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 24 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.6 }}
                  >
                    <div
                      className="flex items-center gap-2.5 border-b px-4 py-3"
                      style={{ borderColor: 'var(--color-border)' }}
                    >
                      <div
                        className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)]"
                        style={{ backgroundColor: 'var(--color-accent-soft)' }}
                      >
                        <CornerDownRight
                          size={13}
                          color="var(--color-accent)"
                        />
                      </div>
                      <span
                        className="truncate text-[12px] font-semibold"
                        style={{ color: 'var(--color-text)' }}
                      >
                        {activeMatch.label}
                      </span>
                      <span
                        className="ml-auto text-[10px] font-semibold uppercase"
                        style={{
                          color: 'var(--color-text-subtle)',
                          letterSpacing: 'var(--tracking-caps)',
                        }}
                      >
                        {t('commandPalette.actions')}
                      </span>
                    </div>
                    <ul className="flex-1 overflow-y-auto p-2">
                      {actionPanel.actions.map((sec, i) => {
                        const Icon = sec.icon;
                        const isActive = i === actionPanel.activeIndex;
                        return (
                          <li key={sec.id}>
                            <button
                              type="button"
                              onMouseEnter={() =>
                                useCommandPalette.setState((s) =>
                                  s.actionPanel
                                    ? { actionPanel: { ...s.actionPanel, activeIndex: i } }
                                    : s,
                                )
                              }
                              onClick={() => {
                                useCommandPalette.setState((s) =>
                                  s.actionPanel
                                    ? { actionPanel: { ...s.actionPanel, activeIndex: i } }
                                    : s,
                                );
                                executeActionPanel();
                              }}
                              className="flex w-full items-center gap-3 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors duration-100"
                              style={{
                                backgroundColor: isActive
                                  ? 'var(--color-accent-soft)'
                                  : 'transparent',
                                color: 'var(--color-text)',
                              }}
                            >
                              {Icon && (
                                <span
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
                                  style={{
                                    backgroundColor: isActive
                                      ? 'var(--color-accent-soft)'
                                      : 'transparent',
                                  }}
                                >
                                  <Icon
                                    size={14}
                                    style={{
                                      color: isActive
                                        ? 'var(--color-accent)'
                                        : 'var(--color-text-subtle)',
                                    }}
                                  />
                                </span>
                              )}
                              <span
                                className="min-w-0 flex-1 truncate text-[13px] font-medium"
                                style={{
                                  fontWeight: isActive ? 600 : 400,
                                }}
                              >
                                {sec.label}
                              </span>
                              {/* Number badge for the first 9 actions so the
                                  ⌘/Ctrl+1-9 shortcut is discoverable. */}
                              {i < 9 && (
                                <span
                                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[10px] font-medium"
                                  style={{
                                    borderColor: 'var(--color-border)',
                                    backgroundColor: isActive
                                      ? 'var(--color-accent-soft)'
                                      : 'var(--color-surface-2)',
                                    color: isActive
                                      ? 'var(--color-accent)'
                                      : 'var(--color-text-subtle)',
                                    fontFamily: 'var(--font-mono)',
                                  }}
                                >
                                  {i + 1}
                                </span>
                              )}
                              {sec.hint && (
                                <span
                                  className="shrink-0 text-[11px]"
                                  style={{ color: 'var(--color-text-subtle)' }}
                                >
                                  {sec.hint}
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* ===== Status bar ===== */}
            <div
              className="flex items-center gap-3 border-t px-4 py-2 text-[11px]"
              style={{
                borderColor: 'var(--color-border-subtle)',
                backgroundColor: 'var(--color-surface-sunken)',
                color: 'var(--color-text-subtle)',
              }}
            >
              <span className="flex items-center gap-1.5 tnum" style={{ fontFamily: 'var(--font-mono)' }}>
                <Command size={11} style={{ color: 'var(--color-accent)' }} />
                <span style={{ color: 'var(--color-text-muted)' }}>{cursorPos}</span>
              </span>
              <span
                className="h-3 w-px"
                style={{ backgroundColor: 'var(--color-border)' }}
              />
              <span className="flex items-center gap-1.5">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                <span>{t('commandPalette.navigate')}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>⏎</Kbd>
                <span>{t('commandPalette.run')}</span>
              </span>
              {activeMatch?.actions?.length ? (
                <span className="flex items-center gap-1.5">
                  <Kbd>
                    <TabIcon size={10} />
                  </Kbd>
                  <span>{t('commandPalette.actions')}</span>
                </span>
              ) : null}
              <span className="flex items-center gap-1.5">
                <History size={11} />
                <span className="flex items-center gap-0.5">
                  <Kbd>⌃↑</Kbd>
                  <ChevronRight size={9} />
                  <Kbd>⌃↓</Kbd>
                </span>
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                <Kbd>Esc</Kbd>
                <span>{t('common.close')}</span>
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
