// src/player/visualizer/modes/fume/FumeVisualizer.tsx
// Shader smoke background. Uses @paper-design/shaders-react's MeshGradient —
// "a flowing composition of color spots ... transformed by organic distortion" —
// which reads as a soft fume/smoke field. Colours come from the theme (or
// concrete hex fallbacks, since WebGL can't resolve CSS variables). The shader
// `speed` uniform scales with audioPower so the smoke flows faster when louder.
//
// Lyrics are overlaid centre-screen and crossfade per line (AnimatePresence):
// each line fades in over 400ms with a slight scale-up; the active line is
// large and bright. Reduced motion freezes the shader (speed 0) and makes line
// swaps instant.

import { AnimatePresence, motion } from 'framer-motion';
import { MeshGradient } from '@paper-design/shaders-react';
import { useReducedMotion } from '../../../../lib/useReducedMotion';
import type { VisualizerSharedProps } from '../../../types';

// Concrete fallback colours (WebGL can't consume CSS variables).
const FALLBACK_COLORS = ['#7c5cff', '#4a3aff', '#ff5ca8', '#0b0b12'];
const FALLBACK_BG = '#0b0b12';

export function FumeVisualizer({
  currentLineIndex,
  lines,
  theme,
  audioPower,
  title,
  artist,
}: VisualizerSharedProps) {
  const reduced = useReducedMotion();
  const background = theme?.background ?? FALLBACK_BG;

  const colors = theme
    ? [theme.primary, theme.secondary, theme.accent, theme.background]
    : FALLBACK_COLORS;

  // Shader flow speed: ~0.3 (silent) → ~1.1 (loud). Frozen when reduced.
  const speed = reduced ? 0 : 0.3 + Math.min(1, Math.max(0, audioPower)) * 0.8;

  const currentLine = currentLineIndex >= 0 ? lines[currentLineIndex] : null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background,
        overflow: 'hidden',
      }}
    >
      <MeshGradient
        colors={colors}
        speed={speed}
        distortion={0.5}
        swirl={0.3}
        grainMixer={0.2}
        grainOverlay={0.1}
        style={{ width: '100%', height: '100%' }}
      />

      {/* Centre lyric overlay — crossfades per line. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 10%',
          pointerEvents: 'none',
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={currentLineIndex}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={
              reduced ? { duration: 0.01 } : { duration: 0.4, ease: 'easeOut' }
            }
            style={{
              maxWidth: 1000,
              textAlign: 'center',
              fontSize: 'clamp(28px, 5vw, 52px)',
              fontWeight: 700,
              color: theme?.text ?? 'var(--color-text)',
              textShadow: '0 2px 30px rgba(0,0,0,0.5)',
              lineHeight: 1.3,
            }}
          >
            {currentLine ? (
              currentLine.text
            ) : (
              <span
                style={{
                  color: theme?.accent ?? 'var(--color-accent)',
                  opacity: 0.9,
                }}
              >
                {title}
                {artist ? ` — ${artist}` : ''}
              </span>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
