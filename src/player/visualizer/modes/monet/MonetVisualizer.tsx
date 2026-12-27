// src/player/visualizer/modes/monet/MonetVisualizer.tsx
// Impressionist colour-block mode. Five large, heavily-blurred radial-gradient
// blocks drift slowly around the canvas (framer-motion mirror loops, 22-30s).
// When a theme is present its 5 colours are used; otherwise CSS variables
// provide the palette (these are plain DOM divs, so CSS vars resolve fine).
// The drift amplitude scales with the audioBands average.
//
// Lyrics render centre-screen in a large font (clamp(32px, 6vw, 64px)); the
// current line is painted in the accent colour, neighbouring lines dim to a
// low opacity. Reduced motion freezes the blocks (no drift).

import { motion } from 'framer-motion';
import { useReducedMotion } from '../../../../lib/useReducedMotion';
import type { LyricLine, VisualizerSharedProps } from '../../../types';

// Base centre positions (percent) + per-block sizing/timing for the 5 spots.
const BLOCK_LAYOUT: Array<{
  left: string;
  top: string;
  size: number;
  duration: number;
  delay: number;
}> = [
  { left: '20%', top: '30%', size: 520, duration: 24, delay: 0 },
  { left: '75%', top: '25%', size: 460, duration: 28, delay: 1.5 },
  { left: '50%', top: '70%', size: 560, duration: 22, delay: 0.8 },
  { left: '15%', top: '75%', size: 420, duration: 30, delay: 2.2 },
  { left: '80%', top: '65%', size: 500, duration: 26, delay: 0.4 },
];

const HALF_WINDOW = 2;

export function MonetVisualizer({
  currentLineIndex,
  lines,
  theme,
  audioBands,
  title,
  artist,
}: VisualizerSharedProps) {
  const reduced = useReducedMotion();
  const background = theme?.background ?? 'var(--color-background)';

  const colors = theme
    ? [theme.primary, theme.secondary, theme.accent, theme.background, theme.text]
    : [
        'var(--color-accent)',
        'var(--color-surface-2)',
        'var(--color-surface)',
        'var(--color-background)',
        'var(--color-text)',
      ];

  // Average band energy drives the drift amplitude (clamped 0..1).
  const bandsAvg =
    audioBands.length > 0
      ? audioBands.reduce((a, b) => a + b, 0) / audioBands.length
      : 0;
  const drift = 30 + Math.min(1, Math.max(0, bandsAvg)) * 70;

  // Build a small window of lines around the current one so neighbours dim.
  const start = Math.max(0, currentLineIndex - HALF_WINDOW);
  const end = Math.min(lines.length - 1, currentLineIndex + HALF_WINDOW);
  const visible: Array<{ line: LyricLine; index: number }> = [];
  if (currentLineIndex >= 0) {
    for (let i = start; i <= end; i++) {
      visible.push({ line: lines[i], index: i });
    }
  }

  const accent = theme?.accent ?? 'var(--color-accent)';
  const showTitle = currentLineIndex < 0;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background,
        overflow: 'hidden',
      }}
    >
      {/* Drifting colour blocks. */}
      {BLOCK_LAYOUT.map((b, i) => {
        const color = colors[i % colors.length];
        return (
          <motion.div
            key={i}
            initial={false}
            animate={
              reduced
                ? undefined
                : {
                    x: [-drift, drift],
                    y: [-drift * 0.7, drift * 0.7],
                  }
            }
            transition={
              reduced
                ? { duration: 0 }
                : {
                    duration: b.duration,
                    delay: b.delay,
                    repeat: Infinity,
                    repeatType: 'mirror',
                    ease: 'easeInOut',
                  }
            }
            style={{
              position: 'absolute',
              left: b.left,
              top: b.top,
              width: b.size,
              height: b.size,
              marginLeft: -b.size / 2,
              marginTop: -b.size / 2,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${color} 0%, transparent 70%)`,
              filter: 'blur(80px)',
              opacity: 0.7,
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* Centre lyrics — large font, current line in accent. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 8%',
          pointerEvents: 'none',
        }}
      >
        {showTitle ? (
          <div
            style={{
              textAlign: 'center',
              fontSize: 'clamp(32px, 6vw, 64px)',
              fontWeight: 800,
              color: accent,
              textShadow: '0 2px 40px rgba(0,0,0,0.5)',
              lineHeight: 1.25,
            }}
          >
            {title}
            {artist ? (
              <div
                style={{
                  fontSize: '0.5em',
                  fontWeight: 500,
                  color: theme?.text ?? 'var(--color-text)',
                  opacity: 0.7,
                  marginTop: 8,
                }}
              >
                {artist}
              </div>
            ) : null}
          </div>
        ) : (
          visible.map(({ line, index }) => {
            const isActive = index === currentLineIndex;
            return (
              <motion.div
                key={index}
                animate={{ opacity: isActive ? 1 : 0.35, scale: isActive ? 1 : 0.9 }}
                transition={reduced ? { duration: 0.01 } : { duration: 0.3 }}
                style={{
                  fontSize: isActive
                    ? 'clamp(32px, 6vw, 64px)'
                    : 'clamp(20px, 3vw, 32px)',
                  fontWeight: isActive ? 800 : 500,
                  color: isActive ? accent : theme?.text ?? 'var(--color-text)',
                  textAlign: 'center',
                  margin: '6px 0',
                  textShadow: isActive
                    ? '0 2px 40px rgba(0,0,0,0.5)'
                    : '0 1px 12px rgba(0,0,0,0.4)',
                  lineHeight: 1.25,
                  maxWidth: 1000,
                }}
              >
                {line.text}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
