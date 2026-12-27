import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  FolderOpen,
  GripVertical,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { open } from '../lib/dialog';
import { selectCurrentTrack, usePlayer } from './usePlayer';
import { pause, play, seek as audioSeek, setVolume as audioSetVolume } from './audioElement';
import { loadTracksFromPaths } from './usePlaylistLoader';
import { Modal, RollingNumber, SegmentedControl, Skeleton, toast } from '../components/ui';
import { useReducedMotion } from '../lib/useReducedMotion';
import VolumeSlider from './VolumeSlider';
import { usePlayerSettings } from './usePlayerSettings';
import { useAudioAnalyser } from './audio/useAudioAnalyser';
import { useLyrics } from './lyrics/useLyrics';
import { useTheme } from './theme/useTheme';
import { setAiThemeConfigGetter } from './theme/aiTheme';
import { VisualizerStage } from './visualizer/VisualizerStage';
import SearchPanel from './SearchPanel';
import PlayerSettings from './PlayerSettings';
import type { PlayMode, Track, VisualizerMode } from './types';

// src/player/PlayerPanel.tsx
// Phase 5 — Folia-grade full-screen immersive stage. The whole viewport is the
// VisualizerStage; floating glass chrome (top bar + bottom transport) auto-hides
// after 3s of mouse inactivity when immersiveMode is on. Right-side slide-out
// panels host online search (SearchPanel) and the play queue (drag-to-reorder).
// A gear icon opens a Modal-wrapped PlayerSettings. All prior functionality is
// preserved: file import (picker + stage-wide drag-drop), playlist management
// (reorder / remove / clear), transport (play / pause / seek / volume / mode),
// and Esc-to-close (closes side panel → settings → stage in that order).
// Mounting is gated by usePlayer.isPanelOpen.

const formatTime = (s: number | undefined): string => {
  if (!s || !Number.isFinite(s)) return '--:--';
  const total = Math.floor(s);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

const PLAY_MODE_ICONS: Record<PlayMode, typeof Repeat> = {
  single: Repeat1,
  list: Repeat,
  shuffle: Shuffle,
};

// Labels are resolved via i18n keys `player.modeSingle/modeList/modeShuffle`
// at render time — see cyclePlayMode + RoundButton title props below.

const NEXT_PLAY_MODE: Record<PlayMode, PlayMode> = {
  single: 'list',
  list: 'shuffle',
  shuffle: 'single',
};

const PLAY_MODE_LABEL_KEY: Record<PlayMode, 'player.modeSingle' | 'player.modeList' | 'player.modeShuffle'> = {
  single: 'player.modeSingle',
  list: 'player.modeList',
  shuffle: 'player.modeShuffle',
};

const SPRING = { type: 'spring' as const, stiffness: 280, damping: 32 };
const CHROME_HIDE_MS = 3000;

// ---------------------------------------------------------------------------
// Small reusable button (kept local to avoid a shared file for one icon-btn)
// ---------------------------------------------------------------------------

const RoundButton = ({
  onClick,
  label,
  children,
  size = 40,
  accent,
  disabled,
  active,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  size?: number;
  accent?: boolean;
  disabled?: boolean;
  active?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className="flex items-center justify-center rounded-full transition-colors hover:bg-[var(--color-surface-2)] disabled:opacity-40 disabled:hover:bg-transparent"
    style={{
      width: size,
      height: size,
      color: accent || active ? 'var(--color-accent)' : 'var(--color-text)',
    }}
  >
    {children}
  </button>
);

// ---------------------------------------------------------------------------
// Playlist row with native HTML5 drag-and-drop reorder
// ---------------------------------------------------------------------------

interface RowProps {
  track: Track;
  active: boolean;
  onPlay: () => void;
  onRemove: () => void;
  onReorder: (fromId: string, toId: string) => void;
}

const PlaylistRow = ({ track, active, onPlay, onRemove, onReorder }: RowProps) => {
  const { t } = useTranslation();
  const [dragOver, setDragOver] = useState(false);
  const coverSrc = track.coverB64
    ? `data:image/jpeg;base64,${track.coverB64}`
    : track.coverUrl ?? null;

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', track.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const fromId = e.dataTransfer.getData('text/plain');
        if (fromId && fromId !== track.id) onReorder(fromId, track.id);
      }}
      onClick={onPlay}
      className="group flex cursor-pointer items-center gap-3 rounded-[var(--radius-md)] px-2 py-2 transition-colors"
      style={{
        backgroundColor: dragOver
          ? 'var(--color-accent-soft)'
          : active
            ? 'var(--color-surface-2)'
            : 'transparent',
      }}
    >
      {/* drag handle (hidden until hover) */}
      <span
        className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
        style={{ color: 'var(--color-text-subtle)' }}
      >
        <GripVertical size={14} />
      </span>

      {/* cover */}
      <div
        className="flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)]"
        style={{
          width: 36,
          height: 36,
          backgroundColor: 'var(--color-surface-2)',
        }}
      >
        {coverSrc ? (
          <img src={coverSrc} alt="" className="h-full w-full object-cover" draggable={false} />
        ) : (
          <Music size={14} color="var(--color-text-muted)" />
        )}
      </div>

      {/* meta */}
      <div className="min-w-0 flex-1">
        <div
          className="truncate text-[13px]"
          style={{
            color: active ? 'var(--color-accent)' : 'var(--color-text)',
            fontWeight: active ? 600 : 400,
          }}
          title={track.title || t('player.untitled')}
        >
          {track.title || t('player.untitled')}
        </div>
        <div
          className="truncate text-[11px]"
          style={{ color: 'var(--color-text-muted)' }}
          title={track.artist}
        >
          {track.artist || '—'}
        </div>
      </div>

      {/* source badge */}
      {track.source === 'converted' && (
        <span
          className="shrink-0 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[10px]"
          style={{
            backgroundColor: 'var(--color-accent-soft)',
            color: 'var(--color-accent)',
          }}
        >
          {t('playerPanel.convertedBadge')}
        </span>
      )}

      <span
        className="shrink-0 text-[11px] tabular-nums"
        style={{ color: 'var(--color-text-subtle)', minWidth: 40, textAlign: 'right' }}
      >
        {formatTime(track.duration)}
      </span>

      {/* delete (hidden until hover) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label={t('playerPanel.remove')}
        title={t('playerPanel.remove')}
        className="flex shrink-0 items-center justify-center rounded-[var(--radius-sm)] opacity-0 transition-opacity hover:bg-[var(--color-surface-2)] group-hover:opacity-100"
        style={{ width: 24, height: 24, color: 'var(--color-text-subtle)' }}
      >
        <X size={14} />
      </button>
    </div>
  );
};

// Skeleton placeholder mirroring PlaylistRow: cover + title/artist bars +
// duration bar. Same padding so the loading state matches the real list.
const PlaylistSkeletonRow = () => (
  <div className="flex items-center gap-3 rounded-[var(--radius-md)] px-2 py-2">
    <Skeleton width={36} height={36} borderRadius="var(--radius-sm)" className="shrink-0" />
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Skeleton width="50%" height={13} />
      <Skeleton width="30%" height={11} />
    </div>
    <Skeleton width={40} height={11} className="shrink-0" />
  </div>
);

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

type SidePanel = 'search' | 'queue' | null;

const PlayerPanel = () => {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const isOpen = usePlayer((s) => s.isPanelOpen);
  const playlist = usePlayer((s) => s.playlist);
  const track = usePlayer(selectCurrentTrack);
  const status = usePlayer((s) => s.status);
  const currentTime = usePlayer((s) => s.currentTime);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const playMode = usePlayer((s) => s.playMode);

  const closePanel = usePlayer((s) => s.closePanel);
  const clearPlaylist = usePlayer((s) => s.clearPlaylist);
  const removeTrack = usePlayer((s) => s.removeTrack);
  const reorderPlaylist = usePlayer((s) => s.reorderPlaylist);
  const playTrack = usePlayer((s) => s.playTrack);
  const togglePlay = usePlayer((s) => s.togglePlay);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const seek = usePlayer((s) => s.seek);
  const setVolume = usePlayer((s) => s.setVolume);
  const setPlayMode = usePlayer((s) => s.setPlayMode);
  const addTracks = usePlayer((s) => s.addTracks);

  // Settings (persisted) — drive visualizer mode + immersive chrome auto-hide.
  const visualizerMode = usePlayerSettings((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerSettings((s) => s.setVisualizerMode);
  const immersiveMode = usePlayerSettings((s) => s.immersiveMode);

  // Audio analyser → MotionValues fed straight into VisualizerStage.
  const { audioPower, audioBands } = useAudioAnalyser();

  // Lyrics + theme pipelines (lazy-loaded per track).
  const { lines, currentIndex } = useLyrics(track);
  const lyricsSummary = useMemo(() => {
    if (lines.length === 0) return '';
    return lines
      .slice(0, 4)
      .map((l) => l.text)
      .filter(Boolean)
      .join(' ')
      .slice(0, 200);
  }, [lines]);
  const { theme } = useTheme(track, lyricsSummary);

  // Cover URL: local tracks use embedded base64, online tracks use coverUrl.
  const coverUrl = useMemo<string | null>(() => {
    if (!track) return null;
    if (track.source === 'netease') return track.coverUrl ?? null;
    return track.coverB64 ? `data:image/jpeg;base64,${track.coverB64}` : null;
  }, [track]);

  // Wire the AI theme config getter to read live from the settings store.
  // Runs once on mount; aiTheme.ts reads this lazily when enhancing themes.
  useEffect(() => {
    setAiThemeConfigGetter(() => usePlayerSettings.getState().aiTheme);
  }, []);

  // Independent audio import entry: opens a native file picker filtered to
  // common audio containers, then loads metadata + pushes the tracks into the
  // playlist. Falls back silently outside Tauri (browser dev).
  const [isImporting, setIsImporting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const importFromPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      setIsImporting(true);
      try {
        const loaded = await loadTracksFromPaths(paths, 'local');
        addTracks(loaded);
        if (loaded.length > 0) {
          toast.success(t('toast.addedToPlaylist'));
        }
      } finally {
        setIsImporting(false);
      }
    },
    [addTracks, t],
  );

  const handleImport = useCallback(async () => {
    try {
      const result = await open({
        multiple: true,
        filters: [
          {
            name: t('common.importAudio'),
            extensions: ['mp3', 'flac', 'wav', 'aac', 'ogg', 'opus', 'm4a'],
          },
        ],
      });
      if (!result) return;
      const paths = (Array.isArray(result) ? result : [result]).filter(
        (p): p is string => typeof p === 'string' && p.length > 0,
      );
      await importFromPaths(paths);
    } catch {
      // dialog plugin unavailable (browser dev) — ignore.
    }
  }, [importFromPaths, t]);

  // Drag-and-drop onto the whole stage: extract filesystem paths from the
  // dropped File objects (Tauri exposes `path` on File) and import them.
  const handleStageDragOver = useCallback((e: DragEvent) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setIsDragOver(true);
    }
  }, []);

  const handleStageDragLeave = useCallback((e: DragEvent) => {
    // Only clear when leaving the stage container itself (not bubbling from kids).
    if (e.currentTarget === e.target) setIsDragOver(false);
  }, []);

  const handleStageDrop = useCallback(
    (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      setIsDragOver(false);
      const files = e.dataTransfer.files;
      if (!files || files.length === 0) return;
      const paths: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const p = (files[i] as unknown as { path?: string }).path;
        if (p) paths.push(p);
      }
      void importFromPaths(paths);
    },
    [importFromPaths],
  );

  const isPlaying = status === 'playing';
  const isBuffering = status === 'buffering';

  const handlePlayPause = useCallback(() => {
    if (!track) return;
    // Ignore play/pause clicks while buffering — the audio element is
    // mid-load and toggling the store now would race with the waiting/
    // playing events the bridge listens to.
    if (isBuffering) return;
    togglePlay();
    if (status === 'paused' || status === 'idle') {
      void play(track.path);
    } else {
      pause();
    }
  }, [track, status, isBuffering, togglePlay]);

  const handleSeek = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const t = parseFloat(e.target.value);
      seek(t);
      audioSeek(t);
    },
    [seek],
  );

  const handleVolume = useCallback(
    (v: number) => {
      setVolume(v);
      audioSetVolume(v);
    },
    [setVolume],
  );

  const cyclePlayMode = useCallback(() => {
    setPlayMode(NEXT_PLAY_MODE[playMode]);
  }, [playMode, setPlayMode]);

  const PlayModeIcon = useMemo(() => PLAY_MODE_ICONS[playMode], [playMode]);

  // Visualizer mode SegmentedControl options (top bar).
  const vizOptions = useMemo(
    () => [
      { value: 'classic' as VisualizerMode, label: t('player.visualizerClassic') },
      { value: 'cadenza' as VisualizerMode, label: t('player.visualizerCadenza') },
      { value: 'fume' as VisualizerMode, label: t('player.visualizerFume') },
      { value: 'monet' as VisualizerMode, label: t('player.visualizerMonet') },
    ],
    [t],
  );

  // ----- Side panels + settings modal state -----
  const [sidePanel, setSidePanel] = useState<SidePanel>(null);
  const [showSettings, setShowSettings] = useState(false);

  const toggleSidePanel = useCallback((p: 'search' | 'queue') => {
    setSidePanel((cur) => (cur === p ? null : p));
  }, []);

  // ----- Immersive chrome auto-hide -----
  // After CHROME_HIDE_MS of mouse inactivity (and only when immersiveMode is on
  // with no side panel / settings open) the top + bottom chrome fades out.
  // Any mouse movement reveals it again and re-arms the timer.
  const [chromeHidden, setChromeHidden] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const shouldPin =
      !immersiveMode || sidePanel !== null || showSettings;
    if (shouldPin) {
      setChromeHidden(false);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      return;
    }
    // Arm the initial hide timer.
    setChromeHidden(false);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setChromeHidden(true);
    }, CHROME_HIDE_MS);
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isOpen, immersiveMode, sidePanel, showSettings]);

  const handleMouseMove = useCallback(() => {
    if (!immersiveMode || sidePanel !== null || showSettings) {
      setChromeHidden(false);
      return;
    }
    setChromeHidden(false);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setChromeHidden(true);
    }, CHROME_HIDE_MS);
  }, [immersiveMode, sidePanel, showSettings]);

  // Esc: close side panel → settings → the stage itself (in that order).
  // Side panel is checked first because it's the most "in front" surface —
  // settings opens as a modal above the side panel, but a side panel without
  // settings is the topmost layer the user expects Esc to dismiss first.
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (sidePanel !== null) {
        setSidePanel(null);
      } else if (showSettings) {
        setShowSettings(false);
      } else {
        closePanel();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, showSettings, sidePanel, closePanel]);

  // Reset transient UI state when the stage closes so a reopen starts clean.
  useEffect(() => {
    if (!isOpen) {
      setSidePanel(null);
      setShowSettings(false);
      setChromeHidden(false);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    }
  }, [isOpen]);

  const seekPct = duration ? (currentTime / duration) * 100 : 0;
  const metaSuffix = track?.album ? ` · ${track.album}` : '';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[7000] overflow-hidden"
          style={{ backgroundColor: 'var(--color-background)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseMove={handleMouseMove}
          onDragOver={handleStageDragOver}
          onDragLeave={handleStageDragLeave}
          onDrop={handleStageDrop}
        >
          {/* ===== Stage: visualizer fills the entire viewport ===== */}
          <VisualizerStage
            mode={visualizerMode}
            lines={lines}
            currentIndex={currentIndex}
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            coverUrl={coverUrl}
            title={track?.title ?? ''}
            artist={track?.artist}
          />

          {/* ===== Floating chrome (auto-hides in immersive mode) ===== */}
          <AnimatePresence>
            {!chromeHidden && (
              <motion.div
                key="chrome"
                className="pointer-events-none absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={reduced ? { duration: 0 } : SPRING}
              >
                {/* --- Top bar --- */}
                <motion.div
                  className="pointer-events-auto absolute top-0 inset-x-0 glass"
                  style={{ borderBottom: '1px solid var(--color-border)' }}
                  initial={reduced ? false : { y: -24 }}
                  animate={{ y: 0 }}
                  exit={reduced ? { opacity: 0 } : { y: -24 }}
                  transition={reduced ? { duration: 0 } : SPRING}
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                    {/* left: close + now-playing meta */}
                    <div className="flex min-w-0 items-center gap-2">
                      <RoundButton
                        onClick={closePanel}
                        label={t('playerPanel.collapsePanel')}
                        size={36}
                      >
                        <ChevronDown size={18} />
                      </RoundButton>
                      <div className="min-w-0">
                        <div
                          className="truncate text-[13px] font-semibold"
                          style={{ color: 'var(--color-text)' }}
                          title={track?.title}
                        >
                          {track
                            ? track.title || t('player.untitled')
                            : t('playerPanel.noTrack')}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: 'var(--color-text-muted)' }}
                          title={`${track?.artist ?? ''}${metaSuffix}`}
                        >
                          {track?.artist || '—'}
                          {metaSuffix}
                        </div>
                      </div>
                    </div>

                    {/* right: visualizer mode + settings + search + queue */}
                    <div className="flex items-center gap-2">
                      <SegmentedControl
                        options={vizOptions}
                        value={visualizerMode}
                        onChange={setVisualizerMode}
                        group="panel-visualizer"
                      />
                      <RoundButton
                        onClick={() => setShowSettings(true)}
                        label={t('player.settings')}
                        size={36}
                        active={showSettings}
                      >
                        <Settings size={16} />
                      </RoundButton>
                      <RoundButton
                        onClick={() => toggleSidePanel('search')}
                        label={t('player.search')}
                        size={36}
                        active={sidePanel === 'search'}
                      >
                        <Search size={16} />
                      </RoundButton>
                      <RoundButton
                        onClick={() => toggleSidePanel('queue')}
                        label={t('player.queue')}
                        size={36}
                        active={sidePanel === 'queue'}
                      >
                        <ListMusic size={16} />
                      </RoundButton>
                    </div>
                  </div>
                </motion.div>

                {/* --- Bottom transport --- */}
                <motion.div
                  className="pointer-events-auto absolute bottom-0 inset-x-0 flex justify-center glass"
                  style={{ borderTop: '1px solid var(--color-border)' }}
                  initial={reduced ? false : { y: 24 }}
                  animate={{ y: 0 }}
                  exit={reduced ? { opacity: 0 } : { y: 24 }}
                  transition={reduced ? { duration: 0 } : SPRING}
                >
                  <div style={{ width: '100%', maxWidth: 880, padding: '12px 20px' }}>
                    {/* seek bar */}
                    <div className="flex items-center gap-3">
                      <span
                        className="shrink-0 text-[10px] tabular-nums"
                        style={{ color: 'var(--color-text-muted)', minWidth: 36, textAlign: 'right' }}
                      >
                        <RollingNumber value={currentTime} format={formatTime} duration={0.25} />
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={duration || 0}
                        step={0.1}
                        value={Math.min(currentTime, duration || 0)}
                        onChange={handleSeek}
                        disabled={!track || !duration}
                        className="mf-seek-range"
                        aria-label={t('playerPanel.seek')}
                        style={{
                          background: `linear-gradient(to right, var(--color-accent) ${seekPct}%, var(--color-border) ${seekPct}%)`,
                        }}
                      />
                      <span
                        className="shrink-0 text-[10px] tabular-nums"
                        style={{ color: 'var(--color-text-muted)', minWidth: 36 }}
                      >
                        <RollingNumber value={duration || 0} format={formatTime} />
                      </span>
                    </div>

                    {/* transport row */}
                    <div className="mt-2 flex items-center justify-between gap-3">
                      {/* left: volume */}
                      <div className="flex min-w-[120px] items-center">
                        <VolumeSlider value={volume} onChange={handleVolume} width={100} />
                      </div>

                      {/* center: transport */}
                      <div className="flex items-center gap-2">
                        <RoundButton onClick={prev} label={t('player.prev')} disabled={!track} size={36}>
                          <SkipBack size={18} fill="currentColor" />
                        </RoundButton>
                        <RoundButton
                          onClick={handlePlayPause}
                          label={
                            isBuffering
                              ? t('player.buffering')
                              : isPlaying
                                ? t('player.pause')
                                : t('player.play')
                          }
                          disabled={!track}
                          accent
                          size={48}
                        >
                          {isBuffering ? (
                            <Loader2 size={22} className="animate-spin" />
                          ) : isPlaying ? (
                            <Pause size={22} fill="currentColor" />
                          ) : (
                            <Play size={22} fill="currentColor" />
                          )}
                        </RoundButton>
                        <RoundButton onClick={next} label={t('player.next')} disabled={!track} size={36}>
                          <SkipForward size={18} fill="currentColor" />
                        </RoundButton>
                        <RoundButton
                          onClick={cyclePlayMode}
                          label={t(PLAY_MODE_LABEL_KEY[playMode])}
                          accent
                          size={32}
                        >
                          <PlayModeIcon size={16} />
                        </RoundButton>
                      </div>

                      {/* right: import */}
                      <div className="flex min-w-[120px] items-center justify-end">
                        <RoundButton
                          onClick={handleImport}
                          label={t('common.importAudio')}
                          disabled={isImporting}
                          size={36}
                        >
                          <FolderOpen size={16} />
                        </RoundButton>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ===== Right-side slide-out: search ===== */}
          <AnimatePresence>
            {sidePanel === 'search' && (
              <motion.aside
                key="side-search"
                className="absolute right-0 top-0 bottom-0 z-10"
                style={{ width: 'min(380px, 100%)' }}
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={reduced ? { duration: 0 } : SPRING}
              >
                <SearchPanel />
              </motion.aside>
            )}
          </AnimatePresence>

          {/* ===== Right-side slide-out: queue ===== */}
          <AnimatePresence>
            {sidePanel === 'queue' && (
              <motion.aside
                key="side-queue"
                className="glass absolute right-0 top-0 bottom-0 z-10 flex flex-col"
                style={{
                  width: 'min(380px, 100%)',
                  borderLeft: '1px solid var(--color-border)',
                }}
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={reduced ? { duration: 0 } : SPRING}
              >
                {/* queue header */}
                <div
                  className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
                  style={{ borderBottom: '1px solid var(--color-border)' }}
                >
                  <div
                    className="flex items-center gap-2 text-[12px]"
                    style={{ color: 'var(--color-text-muted)' }}
                  >
                    <ListMusic size={14} />
                    <span>{t('playerPanel.playlistCount', { count: playlist.length })}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleImport}
                      disabled={isImporting}
                      aria-label={t('common.importAudio')}
                      title={t('common.importAudio')}
                      className="flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 transition-colors hover:bg-[var(--color-surface-2)] disabled:opacity-40"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      <FolderOpen size={14} />
                      <span className="text-[12px]">{t('common.importAudio')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={clearPlaylist}
                      disabled={playlist.length === 0}
                      aria-label={t('playerPanel.clearList')}
                      title={t('playerPanel.clearList')}
                      className="flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 transition-colors hover:bg-[var(--color-surface-2)] disabled:opacity-40"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      <Trash2 size={14} />
                      <span className="text-[12px]">{t('playerPanel.clear')}</span>
                    </button>
                  </div>
                </div>

                {/* queue list (reorder via row DnD; file import handled by the
                    stage-wide drop zone which covers this area via bubbling) */}
                <div className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-4">
                  {isImporting && playlist.length === 0 ? (
                    <div className="flex flex-col gap-0.5">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <PlaylistSkeletonRow key={i} />
                      ))}
                    </div>
                  ) : playlist.length === 0 ? (
                    <div
                      className="flex h-full flex-col items-center justify-center gap-2 text-center"
                      style={{ color: 'var(--color-text-subtle)' }}
                    >
                      <ListMusic size={32} />
                      <p className="text-[13px]">{t('player.empty')}</p>
                      <p className="text-[11px]">
                        {t('common.importAudio')} · {t('common.dragDropAdd')}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-0.5">
                      {playlist.map((tr) => (
                        <PlaylistRow
                          key={tr.id}
                          track={tr}
                          active={tr.id === track?.id}
                          onPlay={() => playTrack(tr.id)}
                          onRemove={() => removeTrack(tr.id)}
                          onReorder={reorderPlaylist}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </motion.aside>
            )}
          </AnimatePresence>

          {/* ===== Stage-wide drag-drop indicator ===== */}
          <AnimatePresence>
            {isDragOver && (
              <motion.div
                className="pointer-events-none absolute inset-4 z-20 flex flex-col items-center justify-center gap-3 rounded-[var(--radius-xl)] border-2 border-dashed"
                style={{
                  borderColor: 'var(--color-accent)',
                  backgroundColor: 'var(--color-accent-soft)',
                }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                <FolderOpen size={36} color="var(--color-accent)" />
                <span
                  className="text-[14px] font-medium"
                  style={{ color: 'var(--color-accent)' }}
                >
                  {t('common.dragDropAdd')}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ===== Settings modal ===== */}
          <Modal
            isOpen={showSettings}
            onClose={() => setShowSettings(false)}
            title={t('player.settings')}
            maxWidth={520}
          >
            <PlayerSettings />
          </Modal>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlayerPanel;
