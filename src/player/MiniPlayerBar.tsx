import { useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronUp,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { selectCurrentTrack, usePlayer } from './usePlayer';
import { pause, play, seek as audioSeek, setVolume as audioSetVolume } from './audioElement';
import VolumeSlider from './VolumeSlider';
import { RollingNumber } from '../components/ui';
import type { PlayMode } from './types';

// src/player/MiniPlayerBar.tsx
// 64px-tall bottom-docked mini player. Three regions:
//   left:   cover + title + artist
//   center: prev / play-pause / next + seek bar + time readout
//   right:  volume + play-mode toggle + expand button
// Hides itself (y: 80) when the playlist is empty.

const BAR_HEIGHT = 64;

const formatTime = (s: number): string => {
  if (!Number.isFinite(s) || s < 0) return '0:00';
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

const PLAY_MODE_LABEL_KEY: Record<PlayMode, string> = {
  single: 'player.modeSingle',
  list: 'player.modeList',
  shuffle: 'player.modeShuffle',
};

const NEXT_PLAY_MODE: Record<PlayMode, PlayMode> = {
  single: 'list',
  list: 'shuffle',
  shuffle: 'single',
};

const IconButton = ({
  onClick,
  label,
  children,
  disabled,
  accent,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
  accent?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-label={label}
    title={label}
    className="flex items-center justify-center rounded-[var(--radius-sm)] transition-colors hover:bg-[var(--color-surface-2)] disabled:opacity-40 disabled:hover:bg-transparent"
    style={{
      width: 28,
      height: 28,
      color: accent ? 'var(--color-accent)' : 'var(--color-text)',
    }}
  >
    {children}
  </button>
);

const MiniPlayerBar = () => {
  const track = usePlayer(selectCurrentTrack);
  const status = usePlayer((s) => s.status);
  const currentTime = usePlayer((s) => s.currentTime);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const playMode = usePlayer((s) => s.playMode);
  const hasPlaylist = usePlayer((s) => s.playlist.length > 0);
  const isPanelOpen = usePlayer((s) => s.isPanelOpen);
  const { t } = useTranslation();

  const togglePlay = usePlayer((s) => s.togglePlay);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const setVolume = usePlayer((s) => s.setVolume);
  const setPlayMode = usePlayer((s) => s.setPlayMode);
  const seek = usePlayer((s) => s.seek);
  const openPanel = usePlayer((s) => s.openPanel);

  const isPlaying = status === 'playing';
  const isBuffering = status === 'buffering';
  const coverSrc = track?.coverB64
    ? `data:image/jpeg;base64,${track.coverB64}`
    : null;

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

  const handlePlayPause = useCallback(() => {
    // The store flip triggers the audio bridge to actually play/pause.
    if (!track) return;
    // Ignore toggles while buffering — the audio element is mid-load.
    if (isBuffering) return;
    togglePlay();
    if (status === 'paused' || status === 'idle') {
      // Optimistic: bridge handles actual audio.play() via subscribe.
      void play(track.path);
    } else {
      pause();
    }
  }, [track, status, isBuffering, togglePlay]);

  const PlayModeIcon = PLAY_MODE_ICONS[playMode];

  return (
    <motion.div
      initial={false}
      animate={{ height: hasPlaylist ? BAR_HEIGHT : 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      className="shrink-0 overflow-hidden border-t"
      style={{
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface)',
      }}
      data-mini-player
    >
    <motion.div
      initial={false}
      animate={{ y: hasPlaylist ? 0 : BAR_HEIGHT + 16 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      className="flex w-full items-center gap-4 px-4"
      style={{ height: BAR_HEIGHT }}
    >
      {/* ===== Left: cover + meta ===== */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div
          className="flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)]"
          style={{
            width: 40,
            height: 40,
            backgroundColor: 'var(--color-surface-2)',
          }}
        >
          {coverSrc ? (
            <motion.img
              src={coverSrc}
              alt=""
              className="h-full w-full object-cover"
              draggable={false}
              layoutId={isPanelOpen ? undefined : 'cover-art'}
            />
          ) : (
            <Music size={16} color="var(--color-text-muted)" />
          )}
        </div>
        <div className="min-w-0">
          <div
            className="truncate text-[13px] font-medium"
            style={{ color: 'var(--color-text)' }}
            title={track?.title}
          >
            {track
              ? track.title || t('player.untitled')
              : t('common.notPlaying')}
          </div>
          <div
            className="truncate text-[11px]"
            style={{ color: 'var(--color-text-muted)' }}
            title={track?.artist}
          >
            {track?.artist ?? '—'}
          </div>
        </div>
      </div>

      {/* ===== Center: controls + seek ===== */}
      <div className="flex flex-[1.4] items-center gap-2">
        <IconButton onClick={prev} label={t('player.prev')} disabled={!track}>
          <SkipBack size={16} fill="currentColor" />
        </IconButton>
        <IconButton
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
        >
          {isBuffering ? (
            <Loader2 size={18} className="animate-spin" />
          ) : isPlaying ? (
            <Pause size={18} fill="currentColor" />
          ) : (
            <Play size={18} fill="currentColor" />
          )}
        </IconButton>
        <IconButton onClick={next} label={t('player.next')} disabled={!track}>
          <SkipForward size={16} fill="currentColor" />
        </IconButton>

        <div className="ml-2 flex flex-1 items-center gap-2">
          <span
            className="shrink-0 text-[10px] tabular-nums"
            style={{ color: 'var(--color-text-muted)', minWidth: 32, textAlign: 'right' }}
          >
            {formatTime(currentTime)}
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
              background: `linear-gradient(to right, var(--color-accent) ${
                duration ? (currentTime / duration) * 100 : 0
              }%, var(--color-border) ${
                duration ? (currentTime / duration) * 100 : 0
              }%)`,
            }}
          />
          <span
            className="shrink-0 text-[10px] tabular-nums"
            style={{ color: 'var(--color-text-muted)', minWidth: 32 }}
          >
            <RollingNumber value={duration || 0} format={formatTime} />
          </span>
        </div>
      </div>

      {/* ===== Right: volume + mode + expand ===== */}
      <div className="flex flex-1 items-center justify-end gap-3">
        <VolumeSlider value={volume} onChange={handleVolume} />
        <IconButton
          onClick={cyclePlayMode}
          label={t(PLAY_MODE_LABEL_KEY[playMode])}
          accent
        >
          <PlayModeIcon size={16} />
        </IconButton>
        <IconButton onClick={openPanel} label={t('player.expanded')} disabled={!hasPlaylist}>
          <ChevronUp size={16} />
        </IconButton>
      </div>
    </motion.div>
    </motion.div>
  );
};

export default MiniPlayerBar;
