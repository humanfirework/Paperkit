// src/player/visualizer/modes/cadenza/CadenzaVisualizer.tsx
// Cover 3D floating mode. The cover image is mapped onto a plane that slowly
// rotates and floats inside a Three.js scene; amplitude scales with audioPower.
// A field of small particles whose density tracks the low-frequency bands
// (audioBands[0..4] average) surrounds the cover, and a subtle DepthOfField
// pass (@react-three/postprocessing) adds a dreamy focus. The current lyric
// line is overlaid as HTML at the bottom-centre.
//
// If coverUrl is null a coloured plane (theme.primary / accent) is used so the
// scene never crashes on missing art. useTexture is wrapped in Suspense.
//
// Reduced motion: rotation/float disabled (static plane), particle count fixed.

import { Suspense, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { EffectComposer, DepthOfField } from '@react-three/postprocessing';
import { AnimatePresence, motion } from 'framer-motion';
import * as THREE from 'three';
import { useReducedMotion } from '../../../../lib/useReducedMotion';
import type { Theme, VisualizerSharedProps } from '../../../types';

// Fallback colours used when no theme is available (CSS variables can't be
// fed directly into WebGL, so we resolve to concrete hex values).
const FALLBACK_PRIMARY = '#7c5cff';
const FALLBACK_BG = '#0b0b12';

/** Resolves a display colour for the cover plane. */
function planeColor(theme: Theme | null): string {
  return theme?.primary ?? FALLBACK_PRIMARY;
}

/** Tiny seeded PRNG so particle positions stay stable across renders. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Animated cover rig: a group that rotates/floats; the textured mesh is a
 *  child loaded inside Suspense. The group itself never suspends, so useFrame
 *  keeps running smoothly while the texture loads. */
function CoverRig({
  coverUrl,
  theme,
  audioPower,
  reduced,
}: {
  coverUrl: string | null;
  theme: Theme | null;
  audioPower: number;
  reduced: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  // Keep the latest audioPower in a ref so useFrame (whose callback closure is
  // captured once) always reads the current value without re-subscribing.
  const powerRef = useRef(audioPower);
  powerRef.current = audioPower;

  useFrame((state) => {
    const g = groupRef.current;
    if (!g || reduced) return;
    const p = powerRef.current;
    g.rotation.y += 0.003 + p * 0.012;
    g.rotation.x = Math.sin(state.clock.elapsedTime * 0.3) * 0.15 * (1 + p);
    g.position.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.12 * (1 + p * 2);
  });

  return (
    <group ref={groupRef}>
      <Suspense fallback={<ColoredPlane color={planeColor(theme)} />}>
        {coverUrl ? (
          <TexturedPlane coverUrl={coverUrl} />
        ) : (
          <ColoredPlane color={planeColor(theme)} />
        )}
      </Suspense>
    </group>
  );
}

/** Cover plane with the image as a texture. Suspends while loading. */
function TexturedPlane({ coverUrl }: { coverUrl: string }) {
  const texture = useTexture(coverUrl);
  return (
    <mesh>
      <planeGeometry args={[3, 3]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

/** Plain coloured plane used as the fallback / Suspense fallback. */
function ColoredPlane({ color }: { color: string }) {
  return (
    <mesh>
      <planeGeometry args={[3, 3]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

/** Field of small spheres whose visible count tracks the low-frequency
 *  bands average (audioBands[0..4]). Positions are memoised so they don't
 *  jump around on re-render. */
function Particles({
  audioBands,
  reduced,
}: {
  audioBands: number[];
  reduced: boolean;
}) {
  const positions = useMemo<Array<[number, number, number]>>(() => {
    const arr: Array<[number, number, number]> = [];
    const rng = mulberry32(1337);
    for (let i = 0; i < 80; i++) {
      arr.push([(rng() - 0.5) * 12, (rng() - 0.5) * 8, (rng() - 0.5) * 6 - 2]);
    }
    return arr;
  }, []);

  const lowCount = Math.min(4, audioBands.length);
  const lowAvg =
    lowCount > 0
      ? audioBands.slice(0, lowCount).reduce((a, b) => a + b, 0) / lowCount
      : 0;
  const count = reduced ? 24 : Math.round(24 + lowAvg * 56);

  return (
    <>
      {positions.slice(0, count).map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.04, 8, 8]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.6} />
        </mesh>
      ))}
    </>
  );
}

export function CadenzaVisualizer({
  currentLineIndex,
  lines,
  theme,
  audioPower,
  audioBands,
  coverUrl,
  title,
  artist,
}: VisualizerSharedProps) {
  const reduced = useReducedMotion();
  const background = theme?.background ?? FALLBACK_BG;
  const accent = theme?.accent ?? 'var(--color-accent)';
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
      <Canvas
        camera={{ position: [0, 0, 5], fov: 50 }}
        gl={{ antialias: true }}
        style={{ position: 'absolute', inset: 0 }}
      >
        <color attach="background" args={[background]} />
        <ambientLight intensity={0.6} />
        <CoverRig
          coverUrl={coverUrl}
          theme={theme}
          audioPower={audioPower}
          reduced={reduced}
        />
        <Particles audioBands={audioBands} reduced={reduced} />
        <EffectComposer>
          <DepthOfField
            focusDistance={0}
            focalLength={0.02}
            bokehScale={2}
            height={480}
          />
        </EffectComposer>
      </Canvas>

      {/* Current lyric line overlaid at the bottom-centre (HTML, not the full
          LyricsView). Crossfades per line via AnimatePresence. */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '12%',
          display: 'flex',
          justifyContent: 'center',
          pointerEvents: 'none',
          padding: '0 8%',
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={currentLineIndex}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={reduced ? { duration: 0.01 } : { duration: 0.35 }}
            style={{
              maxWidth: 900,
              textAlign: 'center',
              fontSize: 'clamp(24px, 4vw, 44px)',
              fontWeight: 700,
              color: theme?.text ?? 'var(--color-text)',
              textShadow: '0 2px 24px rgba(0,0,0,0.6)',
              lineHeight: 1.3,
            }}
          >
            {currentLine ? (
              currentLine.text
            ) : (
              <span style={{ color: accent, opacity: 0.9 }}>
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
