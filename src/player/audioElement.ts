import { convertFileSrc } from '@tauri-apps/api/core';
import { usePlayer } from './usePlayer';
import { getSongUrl } from './providers/netease';

// src/player/audioElement.ts
// HTML5 Audio singleton + bridge to the Zustand store. One Audio instance is
// created at module load and shared across MiniPlayerBar / PlayerPanel. The
// bridge subscribes to native media events and pushes the relevant bits into
// usePlayer, while UI controls call back into here to actually drive audio.

// ---------------------------------------------------------------------------
// Singleton Audio instance
// ---------------------------------------------------------------------------

/** Module-level singleton. Created exactly once per JS context. */
const audio: HTMLAudioElement =
  typeof Audio !== 'undefined' ? new Audio() : (null as unknown as HTMLAudioElement);

/** True once initAudioBridge() has run — prevents double-binding listeners. */
let bridgeInitialised = false;

// ---------------------------------------------------------------------------
// Path → URL
// ---------------------------------------------------------------------------

/** Convert a local filesystem path into a URL the <audio> element can load.
 *  Tauri 2 routes this through the asset:// protocol (csp:null in
 *  tauri.conf.json permits loading it). Falls back to the raw path outside
 *  of Tauri (browser dev).
 *
 *  Online stream URLs (http/https/data/blob) are returned as-is — running
 *  them through convertFileSrc would corrupt them (it prepends `asset://`
 *  to anything that looks like a path). */
const toAudioSrc = (path: string): string => {
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:') ||
    path.startsWith('blob:')
  ) {
    return path;
  }
  try {
    return convertFileSrc(path);
  } catch {
    // convertFileSrc may throw when called outside of Tauri (web preview).
    return path;
  }
};

// ---------------------------------------------------------------------------
// Public control API
// ---------------------------------------------------------------------------

/**
 * Load a track and start playback. Replaces the current source.
 * Resolves once play() has been kicked off; caller should still rely on the
 * store's `status` field for authoritative state.
 */
export const play = (path: string): Promise<void> => {
  if (!audio) return Promise.resolve();
  const src = toAudioSrc(path);
  if (audio.src !== src) {
    audio.src = src;
    audio.load();
  }
  audio.volume = usePlayer.getState().volume;
  return audio.play().catch((err) => {
    // Autoplay rejection / decode error — surface as error status.
    usePlayer.getState().setStatus('error');
    console.warn('[player] audio.play() rejected:', err);
  });
};

export const pause = (): void => {
  audio?.pause();
};

export const seek = (time: number): void => {
  if (!audio) return;
  if (Number.isFinite(time)) {
    audio.currentTime = Math.max(0, time);
  }
};

export const setVolume = (v: number): void => {
  if (!audio) return;
  audio.volume = Math.min(1, Math.max(0, v));
};

/** Direct accessor for advanced use (e.g. attaching extra listeners). */
export const getAudioElement = (): HTMLAudioElement => audio;

// ---------------------------------------------------------------------------
// Bridge: wire native Audio events into the Zustand store
// ---------------------------------------------------------------------------

/**
 * Subscribe the global Audio element to usePlayer. Call once at app boot
 * (AppShell useEffect). Safe to call multiple times — subsequent calls are
 * no-ops. The listeners live for the lifetime of the page.
 *
 * - `timeupdate` → setCurrentTime
 * - `loadedmetadata` / `durationchange` → setDuration
 * - `play` / `pause` → status sync (defensive; store is the source of truth
 *   but the browser can pause us e.g. on system sleep)
 * - `waiting` → setStatus('buffering') (online stream is buffering)
 * - `playing` / `canplay` → exit buffering back to playing (if not paused)
 * - `ended` → store.next() (single/list/shuffle handled inside the store)
 * - `error` → online URL refresh+retry; on max retries or local track,
 *   setStatus('error') (or skip to next when there is a next track)
 *
 * Additionally, when the store's volume changes from elsewhere (e.g. UI
 * slider), we mirror it onto the audio element.
 */
export const initAudioBridge = (): void => {
  if (bridgeInitialised || !audio) return;
  bridgeInitialised = true;

  const store = usePlayer.getState;

  // Track the path we're currently bound to so we can detect store-driven
  // track changes and load the new source automatically. The store stays
  // the source of truth for currentTrackId — this just reacts to it.
  let boundPath: string | null = null;

  // Online URL retry bookkeeping. Stream URLs (Netease) expire — on audio
  // error we re-fetch the URL up to MAX_ONLINE_RETRIES times before giving
  // up and skipping to the next track. Reset whenever the track changes.
  const MAX_ONLINE_RETRIES = 2;
  let onlineRetryCount = 0;

  audio.addEventListener('timeupdate', () => {
    store().setCurrentTime(audio.currentTime);
  });

  audio.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audio.duration)) {
      store().setDuration(audio.duration);
    }
  });

  audio.addEventListener('durationchange', () => {
    if (Number.isFinite(audio.duration)) {
      store().setDuration(audio.duration);
    }
  });

  audio.addEventListener('play', () => {
    if (store().status !== 'playing') store().setStatus('playing');
  });

  audio.addEventListener('pause', () => {
    // Only flip to paused when we're not at the end (ended fires its own
    // transition via next()).
    if (store().status === 'playing' && !audio.ended) {
      store().setStatus('paused');
    }
  });

  // C3: buffering state for online streams. `waiting` fires when playback
  // has stopped because the next frame isn't available yet; `playing` fires
  // once it resumes; `canplay` fires when enough data is buffered to start.
  audio.addEventListener('waiting', () => {
    if (store().status === 'playing') {
      store().setStatus('buffering');
    }
  });

  audio.addEventListener('playing', () => {
    // Exit buffering — actual playback has resumed.
    if (store().status === 'buffering') {
      store().setStatus('playing');
    }
  });

  audio.addEventListener('canplay', () => {
    // If we were buffering and the user hasn't paused in the meantime,
    // flip back to playing. When paused, leave the status alone.
    if (store().status === 'buffering' && !audio.paused) {
      store().setStatus('playing');
    }
  });

  audio.addEventListener('ended', () => {
    // Advance. The store decides what "next" means per playMode.
    const s = store();
    if (s.playlist.length > 0 && s.currentTrackId) {
      s.next();
    } else {
      s.setStatus('idle');
      s.setCurrentTime(0);
    }
  });

  audio.addEventListener('error', async () => {
    const s = store();
    const track = s.currentTrackId
      ? s.playlist.find((t) => t.id === s.currentTrackId) ?? null
      : null;

    // C2: refresh expired Netease stream URL and retry playback. Stream
    // URLs typically expire within hours; a 403/404 on load is the
    // canonical signal. We re-fetch via the provider and re-issue play().
    if (
      track &&
      track.source === 'netease' &&
      track.onlineId &&
      onlineRetryCount < MAX_ONLINE_RETRIES
    ) {
      onlineRetryCount += 1;
      s.setStatus('buffering');
      try {
        const songUrl = await getSongUrl(track.onlineId);
        if (songUrl.url && songUrl.url !== boundPath) {
          boundPath = songUrl.url;
          // play() will set audio.src + load + play. Status flips to
          // 'playing' on the next 'play' event, or back to 'error' if
          // this URL also fails (which re-enters this handler).
          void play(songUrl.url);
          return;
        }
      } catch {
        // Re-fetch failed (network / no copyright / VIP-only). Fall
        // through to the skip-or-error path below.
      }
    }

    // Max retries exceeded, local track, or re-fetch returned nothing —
    // surface the error. Skip to the next track when there is one so a
    // single broken URL doesn't halt the whole queue.
    onlineRetryCount = 0;
    if (s.playlist.length > 1 && s.currentTrackId) {
      s.next();
    } else {
      s.setStatus('error');
    }
  });

  // React to store changes: when currentTrackId or status changes, drive
  // the underlying audio element accordingly. This keeps the audio element
  // in sync with store actions triggered from any UI surface.
  usePlayer.subscribe((state, prev) => {
    // --- Track change ---
    if (state.currentTrackId !== prev.currentTrackId) {
      const track = state.currentTrackId
        ? state.playlist.find((t) => t.id === state.currentTrackId) ?? null
        : null;
      if (!track) {
        boundPath = null;
        onlineRetryCount = 0;
        audio.removeAttribute('src');
        audio.load();
        return;
      }
      // Reset retry counter on every genuine track switch — a fresh song
      // deserves its own retry budget.
      onlineRetryCount = 0;
      if (track.path !== boundPath) {
        boundPath = track.path;
        void play(track.path);
      }
    }

    // --- Status change (play / pause) ---
    if (state.status !== prev.status) {
      if (state.status === 'playing') {
        if (audio.paused && audio.src) {
          void audio.play().catch(() => store().setStatus('error'));
        }
      } else if (state.status === 'paused') {
        if (!audio.paused) audio.pause();
      } else if (state.status === 'idle') {
        if (!audio.paused) audio.pause();
        audio.currentTime = 0;
      }
      // 'buffering' is driven by the audio element's own waiting/playing
      // events — no action needed here, the bridge already mirrors them.
    }

    // --- Volume change ---
    if (state.volume !== prev.volume) {
      audio.volume = state.volume;
    }

    // --- Seek ---
    if (state.currentTime !== prev.currentTime) {
      // Only seek if the delta is large enough — timeupdate fires ~4×/s and
      // would otherwise fight the audio element. A >1s jump indicates a
      // user-initiated seek.
      if (Math.abs(audio.currentTime - state.currentTime) > 1) {
        audio.currentTime = state.currentTime;
      }
    }
  });
};
