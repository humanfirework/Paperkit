// src/player/audio/useAudioAnalyser.ts
// Web Audio API analyser that extracts loudness (audioPower) and 32 frequency
// bands (audioBands) from the singleton HTML5 Audio element. Drives the
// visualizers' reactive motion. Mirrors Folia's useAudioAnalyser pattern.
//
// Key gotcha: `createMediaElementSource` can only be called ONCE per
// AudioElement — a second call throws. We guard with a module-level flag and
// reuse the existing source node across hook instances.
//
// The AnalyserNode runs on a requestAnimationFrame loop that we start/stop
// with playback so paused sessions don't burn CPU.

import { useEffect, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { getAudioElement } from '../audioElement';
import { usePlayer } from '../usePlayer';

// ---------------------------------------------------------------------------
// Module-level singletons (one AudioContext + one source per page lifetime)
// ---------------------------------------------------------------------------

let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let mediaSource: MediaElementAudioSourceNode | null = null;
let sourceConnected = false;

/** Lazily build the AudioContext + AnalyserNode + MediaElementSource graph.
 *  Returns null when Web Audio is unavailable (SSR / very old browsers) or
 *  when the audio element isn't ready yet. Idempotent. */
function getAnalyser(): AnalyserNode | null {
  if (analyser) return analyser;
  const audio = getAudioElement();
  if (!audio) return null;

  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;

  try {
    audioCtx = new Ctor();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256; // → 128 frequency bins
    analyser.smoothingTimeConstant = 0.8; // smooth frame-to-frame

    // createMediaElementSource throws if called twice on the same element.
    if (!sourceConnected) {
      mediaSource = audioCtx.createMediaElementSource(audio);
      sourceConnected = true;
    }
    // mediaSource → analyser → destination (so we still hear audio)
    mediaSource!.connect(analyser);
    analyser.connect(audioCtx.destination);
  } catch (err) {
    console.warn('[audioAnalyser] failed to build graph:', err);
    return null;
  }
  return analyser;
}

/** Resume the AudioContext if it was suspended (autoplay policy). Safe to
 *  call repeatedly. */
export async function resumeAudioContext(): Promise<void> {
  const node = getAnalyser();
  if (node && audioCtx?.state === 'suspended') {
    try {
      await audioCtx.resume();
    } catch {
      /* ignore — will retry on next user gesture */
    }
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface AudioAnalyserResult {
  /** Overall loudness 0..1 (smoothed RMS of the waveform). */
  audioPower: ReturnType<typeof useMotionValue<number>>;
  /** 32 normalized frequency bands 0..1. */
  audioBands: ReturnType<typeof useMotionValue<number[]>>;
  /** True once the analyser graph is live and producing data. */
  ready: boolean;
}

const BAND_COUNT = 32;
const EMPTY_BANDS = new Array<number>(BAND_COUNT).fill(0);

export function useAudioAnalyser(): AudioAnalyserResult {
  const audioPower = useMotionValue(0);
  const audioBands = useMotionValue<number[]>(EMPTY_BANDS);
  const [ready, setReady] = useState(false);

  const status = usePlayer((s) => s.status);

  useEffect(() => {
    const node = getAnalyser();
    if (!node) return;
    setReady(true);

    // Buffers reused across frames to avoid GC churn.
    const freqBuffer = new Uint8Array(node.frequencyBinCount); // 128 bins
    // Map 128 bins → 32 bands by averaging groups of 4.
    const binPerBand = Math.floor(freqBuffer.length / BAND_COUNT); // 4

    let rafId = 0;
    let running = false;

    const tick = () => {
      node.getByteFrequencyData(freqBuffer);

      // Overall power: average of all bins, normalized to 0..1.
      let sum = 0;
      for (let i = 0; i < freqBuffer.length; i++) sum += freqBuffer[i];
      const power = sum / freqBuffer.length / 255;
      // Slight gamma curve so quiet tracks still show visible motion.
      audioPower.set(Math.pow(power, 0.7));

      // Down-sample to 32 bands.
      const bands: number[] = new Array(BAND_COUNT);
      for (let b = 0; b < BAND_COUNT; b++) {
        let bandSum = 0;
        const start = b * binPerBand;
        for (let i = 0; i < binPerBand; i++) {
          bandSum += freqBuffer[start + i];
        }
        bands[b] = bandSum / binPerBand / 255;
      }
      audioBands.set(bands);

      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (running) return;
      running = true;
      void resumeAudioContext();
      rafId = requestAnimationFrame(tick);
    };

    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(rafId);
      // Decay to zero so visualizers settle when paused.
      audioPower.set(0);
      audioBands.set(EMPTY_BANDS);
    };

    // Start/stop driven by the player status.
    if (status === 'playing') {
      start();
    } else {
      stop();
    }

    return () => {
      cancelAnimationFrame(rafId);
      running = false;
    };
    // status drives the loop; audioPower/audioBands are stable refs.
  }, [status, audioPower, audioBands]);

  return { audioPower, audioBands, ready };
}
