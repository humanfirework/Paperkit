// src/player/visualizer/modes/classic/ClassicVisualizer.tsx
// Classic lyric-scroll mode (the default). Full-screen centered lyrics over a
// theme-tinted background. The cover art is rendered as a very subtle blurred
// wash (opacity 0.15, blur 60px, overlay blend) and a radial vignette pulses
// subtly with audioPower. Reuses LyricsView for the scrolling/seek behaviour
// (activeScale 1.3, word-by-word highlight on).
//
// When a theme is set, the container background + text colour are overridden by
// theme.background / theme.text. Reduced motion disables the brightness pulse
// (a static vignette is shown instead).

import { motion } from 'framer-motion';
import { useReducedMotion } from '../../../../lib/useReducedMotion';
import { seek } from '../../../audioElement';
import LyricsView from '../../../lyrics/LyricsView';
import type { VisualizerSharedProps } from '../../../types';

export function ClassicVisualizer({
  currentLineIndex,
  lines,
  theme,
  audioPower,
  coverUrl,
}: VisualizerSharedProps) {
  const reduced = useReducedMotion();
  const background = theme?.background ?? 'var(--color-background)';
  const textColor = theme?.text ?? 'var(--color-text)';

  // Vignette opacity pulses with loudness; clamped to a subtle range.
  const pulseOpacity = 0.3 + Math.min(1, Math.max(0, audioPower)) * 0.4;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        background,
        color: textColor,
      }}
    >
      {/* Scrolling lyrics (LyricsView provides its own surface background and
          reads currentTime from the store directly). */}
      <LyricsView
        lines={lines}
        currentIndex={currentLineIndex}
        onSeek={seek}
        activeScale={1.3}
        showWordHighlight
      />

      {/* Subtle blurred cover wash — sits above lyrics as a soft tint so it
          stays visible regardless of the surface colour. pointer-events:none
          keeps lyrics click-to-seek working. */}
      {coverUrl ? (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${coverUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            filter: 'blur(60px)',
            opacity: 0.15,
            transform: 'scale(1.1)',
            mixBlendMode: 'overlay',
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {/* Radial vignette whose brightness pulses with audioPower. */}
      {reduced ? (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(circle at 50% 50%, transparent 35%, rgba(0,0,0,0.55) 100%)',
            opacity: 0.4,
            pointerEvents: 'none',
          }}
        />
      ) : (
        <motion.div
          aria-hidden
          animate={{ opacity: pulseOpacity }}
          transition={{ duration: 0.15 }}
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(circle at 50% 50%, transparent 35%, rgba(0,0,0,0.55) 100%)',
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
