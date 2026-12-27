import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PersistedTrack, PlayMode, PlayerStatus, Track } from './types';

// src/player/usePlayer.ts
// Zustand store powering MiniPlayerBar + PlayerPanel. Persists only the
// minimal playlist shape (path + source), playMode, and volume — runtime
// state (currentTrackId / status / currentTime / duration) is intentionally
// ephemeral so a relaunched session starts silent at idle.

// ---------------------------------------------------------------------------
// Id helpers
// ---------------------------------------------------------------------------

/** Stable hash from a path so we can dedupe and key list items without
 *  keeping the entire track object around. Uses FNV-1a (32-bit) — collision
 *  risk on real-world music libraries is negligible. */
export const pathToId = (path: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < path.length; i++) {
    hash ^= path.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
};

/** Best-effort title from a path when metadata is missing. */
const titleFromPath = (path: string): string => {
  const clean = path.replace(/\\/g, '/');
  const file = clean.split('/').pop() ?? path;
  const dot = file.lastIndexOf('.');
  return dot > 0 ? file.slice(0, dot) : file;
};

/** Rebuild a full Track from a persisted {path, source} stub. */
export const trackFromPersisted = (p: PersistedTrack): Track => ({
  id: pathToId(p.path),
  path: p.path,
  title: titleFromPath(p.path),
  source: p.source,
});

// ---------------------------------------------------------------------------
// Store shape
// ---------------------------------------------------------------------------

export interface PlayerState {
  // Runtime state (NOT persisted)
  currentTrackId: string | null;
  status: PlayerStatus;
  currentTime: number;
  duration: number;
  /** True while a metadata reload pass is running on boot. */
  loadingMeta: boolean;
  /** History of actually-played track ids for shuffle prev() support.
   *  Only populated in shuffle mode — push on every next(), pop on prev().
   *  The current track is NOT in the stack (it's `currentTrackId`). */
  shuffleHistory: string[];

  // Persisted state
  playlist: Track[];
  playMode: PlayMode;
  volume: number;

  // Panel visibility (persisted so a relaunch remembers open/closed state
  // is unnecessary — keep ephemeral to always start closed.)
  isPanelOpen: boolean;

  // Track actions
  addTrack: (track: Track) => void;
  addTracks: (tracks: Track[]) => void;
  removeTrack: (id: string) => void;
  clearPlaylist: () => void;
  reorderPlaylist: (fromId: string, toId: string) => void;
  /** Replace a placeholder track with a fully-populated one (post metadata
   *  reload). No-op if the path is no longer present. */
  upsertTrack: (track: Track) => void;

  // Playback actions
  playTrack: (id: string) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (time: number) => void;
  setVolume: (v: number) => void;
  setPlayMode: (m: PlayMode) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  setStatus: (s: PlayerStatus) => void;
  setLoadingMeta: (v: boolean) => void;

  // Panel actions
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
}

const clampVolume = (v: number) => Math.min(1, Math.max(0, v));

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      currentTrackId: null,
      status: 'idle',
      currentTime: 0,
      duration: 0,
      loadingMeta: false,
      shuffleHistory: [],

      playlist: [],
      playMode: 'list',
      volume: 0.8,
      isPanelOpen: false,

      // ----- Track actions -----
      addTrack: (track) => {
        // Online tracks dedupe by onlineId (their stream URLs expire and
        // change between sessions); local/converted tracks dedupe by path.
        const exists =
          track.source === 'netease' && track.onlineId
            ? get().playlist.some((t) => t.onlineId === track.onlineId)
            : get().playlist.some((t) => t.path === track.path);
        if (exists) return;
        set((s) => ({ playlist: [...s.playlist, track] }));
      },

      addTracks: (tracks) => {
        if (tracks.length === 0) return;
        set((s) => {
          // Track both paths and onlineIds for dedup. Netease stream URLs
          // expire, so two entries with the same onlineId are the same song
          // even if their URLs differ.
          const seenPaths = new Set(s.playlist.map((t) => t.path));
          const seenOnlineIds = new Set(
            s.playlist
              .map((t) => t.onlineId)
              .filter((x): x is string => Boolean(x)),
          );
          const merged = [...s.playlist];
          for (const t of tracks) {
            const dupe =
              t.source === 'netease' && t.onlineId
                ? seenOnlineIds.has(t.onlineId)
                : seenPaths.has(t.path);
            if (!dupe) {
              if (t.source === 'netease' && t.onlineId) {
                seenOnlineIds.add(t.onlineId);
              } else {
                seenPaths.add(t.path);
              }
              merged.push(t);
            }
          }
          return { playlist: merged };
        });
      },

      removeTrack: (id) => {
        set((s) => {
          const playlist = s.playlist.filter((t) => t.id !== id);
          const wasCurrent = s.currentTrackId === id;
          return {
            playlist,
            currentTrackId: wasCurrent ? null : s.currentTrackId,
            status: wasCurrent ? 'idle' : s.status,
            currentTime: wasCurrent ? 0 : s.currentTime,
            duration: wasCurrent ? 0 : s.duration,
            // Drop stale history entries pointing at the removed track.
            shuffleHistory: wasCurrent
              ? []
              : s.shuffleHistory.filter((h) => h !== id),
          };
        });
      },

      clearPlaylist: () =>
        set({
          playlist: [],
          currentTrackId: null,
          status: 'idle',
          currentTime: 0,
          duration: 0,
          isPanelOpen: false,
          shuffleHistory: [],
        }),

      reorderPlaylist: (fromId, toId) => {
        if (fromId === toId) return;
        set((s) => {
          const fromIdx = s.playlist.findIndex((t) => t.id === fromId);
          const toIdx = s.playlist.findIndex((t) => t.id === toId);
          if (fromIdx === -1 || toIdx === -1) return s;
          const next = [...s.playlist];
          const [moved] = next.splice(fromIdx, 1);
          next.splice(toIdx, 0, moved);
          return { playlist: next };
        });
      },

      upsertTrack: (track) => {
        set((s) => {
          const idx = s.playlist.findIndex((t) => t.path === track.path);
          if (idx === -1) {
            // Path may have been added in the meantime; dedupe by path.
            const seen = new Set(s.playlist.map((t) => t.path));
            if (seen.has(track.path)) return s;
            return { playlist: [...s.playlist, track] };
          }
          const next = [...s.playlist];
          next[idx] = { ...track, id: s.playlist[idx].id };
          return { playlist: next };
        });
      },

      // ----- Playback actions -----
      playTrack: (id) => {
        const track = get().playlist.find((t) => t.id === id);
        if (!track) return;
        set({ currentTrackId: id, status: 'playing', currentTime: 0 });
      },

      play: () => {
        if (!get().currentTrackId) return;
        set({ status: 'playing' });
      },

      pause: () => set({ status: 'paused' }),

      togglePlay: () => {
        const { status, currentTrackId } = get();
        if (!currentTrackId) return;
        set({ status: status === 'playing' ? 'paused' : 'playing' });
      },

      next: () => {
        const { playlist, currentTrackId, playMode, shuffleHistory } = get();
        if (playlist.length === 0 || !currentTrackId) return;
        const currentIdx = playlist.findIndex((t) => t.id === currentTrackId);
        if (currentIdx === -1) return;

        let nextId: string;
        let nextHistory = shuffleHistory;
        if (playMode === 'single') {
          nextId = currentTrackId; // repeat current
        } else if (playMode === 'shuffle') {
          if (playlist.length === 1) {
            nextId = currentTrackId;
          } else {
            let r = currentIdx;
            while (r === currentIdx) {
              r = Math.floor(Math.random() * playlist.length);
            }
            nextId = playlist[r].id;
            // Record the current track so prev() can step back to it.
            // Cap the stack to avoid unbounded growth on long sessions.
            nextHistory = [...shuffleHistory, currentTrackId].slice(-200);
          }
        } else {
          // list: sequential loop
          nextId = playlist[(currentIdx + 1) % playlist.length].id;
        }
        set({
          currentTrackId: nextId,
          status: 'playing',
          currentTime: 0,
          shuffleHistory: nextHistory,
        });
      },

      prev: () => {
        const { playlist, currentTrackId, playMode, shuffleHistory } = get();
        if (playlist.length === 0 || !currentTrackId) return;

        // In shuffle mode, pop the history stack to return to the previously
        // played track. This gives a deterministic "back" button rather than
        // the old behaviour of just restarting the current track.
        if (playMode === 'shuffle') {
          if (shuffleHistory.length > 0) {
            const prevId = shuffleHistory[shuffleHistory.length - 1];
            set({
              currentTrackId: prevId,
              status: 'playing',
              currentTime: 0,
              shuffleHistory: shuffleHistory.slice(0, -1),
            });
            return;
          }
          // No history yet (e.g. first track of a shuffle session) — restart.
          set({ currentTime: 0, status: 'playing' });
          return;
        }

        // "single" mode just restarts the current track on prev.
        if (playMode === 'single') {
          set({ currentTime: 0, status: 'playing' });
          return;
        }
        const currentIdx = playlist.findIndex((t) => t.id === currentTrackId);
        if (currentIdx === -1) return;
        const prevId =
          playlist[(currentIdx - 1 + playlist.length) % playlist.length].id;
        set({ currentTrackId: prevId, status: 'playing', currentTime: 0 });
      },

      seek: (time) => set({ currentTime: time }),

      setVolume: (v) => set({ volume: clampVolume(v) }),

      setPlayMode: (m) =>
        set((s) => ({
          playMode: m,
          // Discard shuffle history when leaving shuffle mode — a stale
          // history from a previous shuffle session would produce
          // surprising prev() jumps after switching back.
          shuffleHistory: m === 'shuffle' ? s.shuffleHistory : [],
        })),

      setCurrentTime: (t) => set({ currentTime: t }),

      setDuration: (d) => set({ duration: d }),

      setStatus: (s) => set({ status: s }),

      setLoadingMeta: (v) => set({ loadingMeta: v }),

      // ----- Panel actions -----
      openPanel: () => set({ isPanelOpen: true }),
      closePanel: () => set({ isPanelOpen: false }),
      togglePanel: () => set((s) => ({ isPanelOpen: !s.isPanelOpen })),
    }),
    {
      name: 'mediaforge-player',
      // Only persist playlist (as path+source stubs), playMode, volume.
      // Runtime state (currentTrackId / status / currentTime / duration /
      // isPanelOpen / loadingMeta) deliberately excluded so relaunch starts
      // silent and idle.
      partialize: (state) => ({
        // Netease tracks are deliberately excluded from persistence: their
        // stream URLs expire (typically within hours) and would be stale
        // (403/404) on the next launch. Users can re-add them via search.
        // Only local/converted tracks with stable filesystem paths persist.
        playlist: state.playlist
          .filter((t) => t.source !== 'netease')
          .map((t) => ({ path: t.path, source: t.source })) as PersistedTrack[],
        playMode: state.playMode,
        volume: state.volume,
      }),
      // Rebuild full Track objects (with id + title) from persisted stubs.
      // Metadata (artist/album/duration/cover) gets lazily reloaded by the
      // playlist loader after the audio bridge initialises.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<{
          playlist: PersistedTrack[];
          playMode: PlayMode;
          volume: number;
        }>;
        const playlist = (p.playlist ?? []).map(trackFromPersisted);
        return {
          ...current,
          ...p,
          playlist,
          volume: typeof p.volume === 'number' ? clampVolume(p.volume) : current.volume,
          playMode: p.playMode ?? current.playMode,
        };
      },
    },
  ),
);

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export const selectCurrentTrack = (s: PlayerState): Track | null =>
  s.currentTrackId
    ? s.playlist.find((t) => t.id === s.currentTrackId) ?? null
    : null;
