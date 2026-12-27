// src/player/visualizer/VisualizerStage.tsx
// Container that renders the active visualizer mode. Looks up the mode via the
// registry, converts the audio MotionValues (audioPower / audioBands) into
// reactive state so mode components receive plain numbers per the
// VisualizerSharedProps contract, and crossfades between modes with
// AnimatePresence (old fades out 200ms, new fades in via spring).
//
// NOTE: this component deliberately does NOT subscribe to `currentTime` from
// the usePlayer store. currentTime updates ~4×/sec (timeupdate event) and
// subscribing here would force the entire stage — including heavy Three.js
// / shader mode components — to re-render 4×/sec. None of the mode
// components actually read currentTime from props; ClassicVisualizer embeds
// a <LyricsView> which reads the store itself (and is the only mode that
// needs per-line timing). We pass a stable 0 so VisualizerSharedProps stays
// shape-compatible without triggering re-renders.

import { useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  type MotionValue,
} from 'framer-motion';
import { getVisualizer } from './registry';
import { spring } from '../../lib/motion';
import type {
  LyricLine,
  Theme,
  VisualizerMode,
  VisualizerSharedProps,
} from '../types';

export interface VisualizerStageProps {
  mode: VisualizerMode;
  lines: LyricLine[];
  currentIndex: number;
  theme: Theme | null;
  audioPower: MotionValue<number>;
  audioBands: MotionValue<number[]>;
  coverUrl: string | null;
  title: string;
  artist?: string;
}

export function VisualizerStage({
  mode,
  lines,
  currentIndex,
  theme,
  audioPower,
  audioBands,
  coverUrl,
  title,
  artist,
}: VisualizerStageProps) {
  const entry = getVisualizer(mode);

  // Convert the audio MotionValues into state so mode components (which take
  // plain numbers per VisualizerSharedProps) re-render on every audio frame.
  // Initial values are read synchronously via .get() so the first paint isn't
  // zeroed before the first 'change' event fires.
  const [power, setPower] = useState<number>(() => audioPower.get());
  const [bands, setBands] = useState<number[]>(() => audioBands.get());
  useMotionValueEvent(audioPower, 'change', (v) => setPower(v));
  useMotionValueEvent(audioBands, 'change', (v) => setBands(v));

  if (!entry) return null;

  const ModeComponent = entry.component;

  const sharedProps: VisualizerSharedProps = {
    // currentTime is intentionally 0 — see the module note above. Modes that
    // need real timing (Classic) read it from the store themselves.
    currentTime: 0,
    currentLineIndex: currentIndex,
    lines,
    theme,
    audioPower: power,
    audioBands: bands,
    coverUrl,
    title,
    artist,
  };

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={mode}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: spring }}
        exit={{ opacity: 0, transition: { duration: 0.2 } }}
        style={{ position: 'absolute', inset: 0 }}
      >
        <ModeComponent {...sharedProps} />
      </motion.div>
    </AnimatePresence>
  );
}
