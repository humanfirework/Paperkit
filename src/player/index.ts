// src/player/index.ts
// Barrel exports for the Stage 3.10 lightweight local player module.

export { usePlayer, selectCurrentTrack, pathToId, trackFromPersisted } from './usePlayer';
export type { PlayerState } from './usePlayer';

export {
  play,
  pause,
  seek,
  setVolume,
  getAudioElement,
  initAudioBridge,
} from './audioElement';

export {
  loadTrackMetadata,
  loadTracksFromPaths,
  loadFromConverted,
  refreshPlaylistMetadata,
} from './usePlaylistLoader';

export { default as MiniPlayerBar } from './MiniPlayerBar';
export { default as PlayerPanel } from './PlayerPanel';
export { default as VolumeSlider } from './VolumeSlider';

export type { Track, PlayMode, PlayerStatus, PersistedTrack } from './types';
