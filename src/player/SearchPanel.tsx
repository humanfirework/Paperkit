// src/player/SearchPanel.tsx
// Online music search panel (Phase 2 — Netease Cloud Music). Debounced
// search input with skeleton loading, result rows (cover/title/artist/
// duration), search history (localStorage), and one-click add-to-playlist.
// Styled to match the player's glass theme (see PlayerPanel.tsx).

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Loader2, Music, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePlayer } from './usePlayer';
import { Skeleton, toast } from '../components/ui';
import { buildOnlineTrack, searchMusic } from './providers/netease';
import type { OnlineSearchResult } from './providers/types';
import type { Track } from './types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const formatTime = (s: number | undefined): string => {
  if (!s || !Number.isFinite(s)) return '--:--';
  const total = Math.floor(s);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const HISTORY_KEY = 'mediaforge-search-history';
const HISTORY_LIMIT = 10;
const DEBOUNCE_MS = 300;

/** Read the search history list from localStorage (defensive — never throws). */
const loadHistory = (): string[] => {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? arr.filter((x) => typeof x === 'string').slice(0, HISTORY_LIMIT)
      : [];
  } catch {
    return [];
  }
};

/** Persist the search history list (defensive — never throws). */
const saveHistory = (list: string[]): void => {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // quota / private mode — ignore.
  }
};

// ---------------------------------------------------------------------------
// Row components
// ---------------------------------------------------------------------------

const SearchSkeletonRow = () => (
  <div className="flex items-center gap-3 rounded-[var(--radius-md)] px-2 py-2">
    <Skeleton width={40} height={40} borderRadius="var(--radius-sm)" className="shrink-0" />
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Skeleton width="55%" height={13} />
      <Skeleton width="35%" height={11} />
    </div>
    <Skeleton width={36} height={11} className="shrink-0" />
  </div>
);

interface ResultRowProps {
  song: OnlineSearchResult;
  adding: boolean;
  onAdd: (song: OnlineSearchResult) => void;
}

const SearchResultRow = ({ song, adding, onAdd }: ResultRowProps) => (
  <button
    type="button"
    onClick={() => onAdd(song)}
    disabled={adding}
    className="group flex w-full items-center gap-3 rounded-[var(--radius-md)] px-2 py-2 text-left transition-colors hover:bg-[var(--color-surface-2)] disabled:opacity-60"
  >
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)]"
      style={{ width: 40, height: 40, backgroundColor: 'var(--color-surface-2)' }}
    >
      {song.coverUrl ? (
        <img
          src={song.coverUrl}
          alt=""
          className="h-full w-full object-cover"
          draggable={false}
        />
      ) : (
        <Music size={16} color="var(--color-text-muted)" />
      )}
    </div>
    <div className="min-w-0 flex-1">
      <div
        className="truncate text-[13px]"
        style={{ color: 'var(--color-text)' }}
        title={song.title}
      >
        {song.title}
      </div>
      <div
        className="truncate text-[11px]"
        style={{ color: 'var(--color-text-muted)' }}
        title={song.artist + (song.album ? ` · ${song.album}` : '')}
      >
        {song.artist || '—'}
        {song.album ? ` · ${song.album}` : ''}
      </div>
    </div>
    <span
      className="shrink-0 text-[11px] tabular-nums"
      style={{ color: 'var(--color-text-subtle)', minWidth: 36, textAlign: 'right' }}
    >
      {formatTime(song.duration)}
    </span>
    {adding && (
      <Loader2 size={14} className="shrink-0 animate-spin" color="var(--color-accent)" />
    )}
  </button>
);

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

interface SearchPanelProps {
  onTrackAdded?: (track: Track) => void;
}

const SearchPanel = ({ onTrackAdded }: SearchPanelProps) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<OnlineSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  // Guards against out-of-order responses: only the most recent request's
  // result is applied to state.
  const reqIdRef = useRef(0);

  // Load search history on mount.
  useEffect(() => {
    setHistory(loadHistory());
  }, []);

  // Debounce the query: update debouncedQuery 300ms after the last keystroke.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [query]);

  // Trigger a search whenever the debounced query changes.
  useEffect(() => {
    const q = debouncedQuery;
    if (!q) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    const myId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    searchMusic(q)
      .then((songs) => {
        if (reqIdRef.current !== myId) return; // stale
        setResults(songs);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (reqIdRef.current !== myId) return; // stale
        const msg =
          typeof err === 'string'
            ? err
            : err instanceof Error
              ? err.message
              : String(err);
        setError(msg);
        setLoading(false);
      });
  }, [debouncedQuery]);

  /** Immediate search (Enter key or history click) — bypasses debounce. */
  const runSearch = useCallback((q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setDebouncedQuery(trimmed);
    setHistory((prev) => {
      const next = [trimmed, ...prev.filter((h) => h !== trimmed)].slice(
        0,
        HISTORY_LIMIT,
      );
      saveHistory(next);
      return next;
    });
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runSearch(query);
      }
    },
    [query, runSearch],
  );

  const handleClear = useCallback(() => {
    setQuery('');
    setDebouncedQuery('');
    setResults([]);
    setError(null);
  }, []);

  const handleRetry = useCallback(() => {
    runSearch(debouncedQuery);
  }, [debouncedQuery, runSearch]);

  /** Build a Track from a search result and drop it into the playlist. */
  const handleAdd = useCallback(
    async (song: OnlineSearchResult) => {
      setAddingId(song.id);
      try {
        const track = await buildOnlineTrack(song.id);
        if (!track) {
          toast.error(t('player.noCopyright'));
          return;
        }
        usePlayer.getState().addTracks([track]);
        usePlayer.getState().playTrack(track.id);
        toast.success(t('player.addedToPlaylist'));
        onTrackAdded?.(track);
      } catch (err: unknown) {
        const msg =
          typeof err === 'string'
            ? err
            : err instanceof Error
              ? err.message
              : String(err);
        toast.error(msg);
      } finally {
        setAddingId(null);
      }
    },
    [t, onTrackAdded],
  );

  const showHistory = focused && !debouncedQuery && history.length > 0;

  return (
    <div
      className="flex h-full flex-col glass"
      style={{ borderLeft: '1px solid var(--color-border)' }}
    >
      {/* ===== Search header ===== */}
      <div
        className="shrink-0 px-4 py-3"
        style={{ borderBottom: '1px solid var(--color-border)' }}
      >
        <div className="relative flex items-center">
          <Search
            size={16}
            className="pointer-events-none absolute left-3"
            color="var(--color-text-muted)"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={t('player.searchPlaceholder')}
            aria-label={t('player.searchPlaceholder')}
            className="w-full text-[13px] outline-none"
            style={{
              height: 38,
              paddingLeft: 36,
              paddingRight: query ? 32 : 12,
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={t('player.clear')}
              title={t('player.clear')}
              className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-2)]"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* ===== Body ===== */}
      <div className="relative min-h-0 flex-1 overflow-y-auto px-2 py-2">
        <AnimatePresence mode="wait">
          {loading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col gap-0.5"
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <SearchSkeletonRow key={i} />
              ))}
            </motion.div>
          ) : error ? (
            <motion.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col items-center justify-center gap-3 py-10 text-center"
            >
              <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
                {error}
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="rounded-[var(--radius-md)] px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--color-surface-2)]"
                style={{ color: 'var(--color-accent)' }}
              >
                {t('player.retry')}
              </button>
            </motion.div>
          ) : results.length > 0 ? (
            <motion.div
              key="results"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col gap-0.5"
            >
              {results.map((song) => (
                <SearchResultRow
                  key={song.id}
                  song={song}
                  adding={addingId === song.id}
                  onAdd={handleAdd}
                />
              ))}
            </motion.div>
          ) : debouncedQuery ? (
            <motion.div
              key="noresults"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex h-full flex-col items-center justify-center gap-2 text-center"
            >
              <Search size={28} color="var(--color-text-subtle)" />
              <p className="text-[13px]" style={{ color: 'var(--color-text-subtle)' }}>
                {t('player.noResults')}
              </p>
            </motion.div>
          ) : showHistory ? (
            <motion.div
              key="history"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col gap-0.5"
            >
              <div
                className="px-2 py-1 text-[11px] uppercase tracking-wider"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                {t('player.searchHistory')}
              </div>
              {history.map((h) => (
                <button
                  key={h}
                  type="button"
                  // preventDefault keeps the input focused so the panel
                  // doesn't flicker between history/results states.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runSearch(h)}
                  className="flex w-full items-center gap-2 rounded-[var(--radius-md)] px-2 py-1.5 text-left transition-colors hover:bg-[var(--color-surface-2)]"
                >
                  <Clock size={13} color="var(--color-text-subtle)" className="shrink-0" />
                  <span
                    className="truncate text-[13px]"
                    style={{ color: 'var(--color-text)' }}
                    title={h}
                  >
                    {h}
                  </span>
                </button>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex h-full flex-col items-center justify-center gap-2 text-center"
            >
              <Search size={28} color="var(--color-text-subtle)" />
              <p className="text-[13px]" style={{ color: 'var(--color-text-subtle)' }}>
                {t('player.searchPlaceholder')}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default SearchPanel;
