import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { usePlayer, pathToId } from '../../src/player/usePlayer';
import type { Track } from '../../src/player/types';

// test/unit/usePlayer.test.ts
// Zustand store tests for the local music player. The store persists a
// minimal stub (path + source) and rebuilds full Track objects on rehydrate,
// so we reset localStorage between tests to keep state deterministic.

const mkTrack = (path: string): Track => ({
  id: pathToId(path),
  path,
  title: path.split('/').pop() ?? path,
  source: 'local',
});

const resetPlayer = () => {
  localStorage.removeItem('mediaforge-player');
  usePlayer.setState({
    currentTrackId: null,
    status: 'idle',
    currentTime: 0,
    duration: 0,
    loadingMeta: false,
    playlist: [],
    playMode: 'list',
    volume: 0.8,
    isPanelOpen: false,
  });
};

describe('usePlayer', () => {
  beforeEach(() => {
    resetPlayer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('addTrack appends to the playlist', () => {
    usePlayer.getState().addTrack(mkTrack('/songs/a.mp3'));
    usePlayer.getState().addTrack(mkTrack('/songs/b.mp3'));
    expect(usePlayer.getState().playlist.map((t) => t.path)).toEqual([
      '/songs/a.mp3',
      '/songs/b.mp3',
    ]);
  });

  it('addTrack dedupes by path', () => {
    usePlayer.getState().addTrack(mkTrack('/songs/a.mp3'));
    usePlayer.getState().addTrack(mkTrack('/songs/a.mp3'));
    expect(usePlayer.getState().playlist.length).toBe(1);
  });

  it('removeTrack removes by id and clears currentTrackId if active', () => {
    const t = mkTrack('/songs/a.mp3');
    usePlayer.getState().addTrack(t);
    usePlayer.getState().playTrack(t.id);
    usePlayer.getState().removeTrack(t.id);
    expect(usePlayer.getState().playlist.length).toBe(0);
    expect(usePlayer.getState().currentTrackId).toBeNull();
    expect(usePlayer.getState().status).toBe('idle');
  });

  it('clearPlaylist empties the list and resets runtime state', () => {
    usePlayer.getState().addTrack(mkTrack('/songs/a.mp3'));
    usePlayer.getState().addTrack(mkTrack('/songs/b.mp3'));
    usePlayer.getState().playTrack(usePlayer.getState().playlist[0].id);
    usePlayer.getState().clearPlaylist();
    expect(usePlayer.getState().playlist).toEqual([]);
    expect(usePlayer.getState().currentTrackId).toBeNull();
    expect(usePlayer.getState().status).toBe('idle');
  });

  it('next() in list mode advances sequentially and loops', () => {
    const a = mkTrack('/a.mp3');
    const b = mkTrack('/b.mp3');
    const c = mkTrack('/c.mp3');
    usePlayer.getState().addTracks([a, b, c]);
    usePlayer.getState().playTrack(a.id);
    expect(usePlayer.getState().currentTrackId).toBe(a.id);

    usePlayer.getState().next();
    expect(usePlayer.getState().currentTrackId).toBe(b.id);
    usePlayer.getState().next();
    expect(usePlayer.getState().currentTrackId).toBe(c.id);
    usePlayer.getState().next();
    // Loop back to the first track.
    expect(usePlayer.getState().currentTrackId).toBe(a.id);
  });

  it('next() in shuffle mode never repeats the current track', () => {
    const tracks = [mkTrack('/a.mp3'), mkTrack('/b.mp3'), mkTrack('/c.mp3'), mkTrack('/d.mp3')];
    usePlayer.getState().addTracks(tracks);
    usePlayer.getState().setPlayMode('shuffle');
    usePlayer.getState().playTrack(tracks[0].id);

    // Stub Math.random to deterministic picks so the test is reproducible.
    const seq = [0.5, 0.7, 0.2];
    let i = 0;
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => seq[i++ % seq.length]);

    const start = usePlayer.getState().currentTrackId;
    usePlayer.getState().next();
    const after = usePlayer.getState().currentTrackId;
    expect(after).not.toBe(start);
    expect(usePlayer.getState().playlist.some((t) => t.id === after)).toBe(true);

    spy.mockRestore();
  });

  it('setVolume clamps to [0, 1]', () => {
    usePlayer.getState().setVolume(2);
    expect(usePlayer.getState().volume).toBe(1);
    usePlayer.getState().setVolume(-1);
    expect(usePlayer.getState().volume).toBe(0);
    usePlayer.getState().setVolume(0.5);
    expect(usePlayer.getState().volume).toBe(0.5);
  });

  it('panel open/close/toggle flips isPanelOpen', () => {
    expect(usePlayer.getState().isPanelOpen).toBe(false);
    usePlayer.getState().openPanel();
    expect(usePlayer.getState().isPanelOpen).toBe(true);
    usePlayer.getState().closePanel();
    expect(usePlayer.getState().isPanelOpen).toBe(false);
    usePlayer.getState().togglePanel();
    expect(usePlayer.getState().isPanelOpen).toBe(true);
  });
});
