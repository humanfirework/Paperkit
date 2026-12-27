import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Line, OrbitControls, Points, PointMaterial } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useTranslation } from 'react-i18next';
import type { ConverterModule, ModuleCategory } from '../registry/definition';
import { CATEGORY_COLOR, EDGES } from './ModuleGraph';
import ModuleGraph from './ModuleGraph';
import { useReducedMotion } from '../lib/useReducedMotion';

// src/pages/ModuleGraph3D.tsx
// 3D ecosystem graph — the spiritual centerpiece of the Home page. Modules
// are arranged on a Fibonacci sphere around a glowing Nexus hub; edges curve
// through the hub to express "modules communicate via Nexus". Hovering a
// node highlights its direct connections; clicking opens that module.
//
// Stack: @react-three/fiber (React renderer for three.js) + @react-three/drei
// (helpers: Line, Html, OrbitControls, Points) + @react-three/postprocessing
// (Bloom for the neon glow). The 2D <ModuleGraph> SVG remains as a graceful
// fallback for environments without WebGL (jsdom tests, headless CI, software
// rendering, or `prefers-reduced-motion`).
//
// Performance notes:
//   • Node count is small (~16 modules) so we render plain <mesh> per node
//     — no instancing complexity needed.
//   • Edge geometry is sampled to 20 segments and memoised per from/to pair.
//   • Particle field is a single <Points> with 200 GPU-side sprites.
//   • Bloom is the only postprocessing pass — kept cheap on purpose.

export interface ModuleGraphProps {
  modules: ConverterModule[];
  onSelectModule: (id: string) => void;
}

interface NodePos {
  id: string;
  position: [number, number, number];
  color: string;
  label: string;
  category: ModuleCategory;
}

const SPHERE_RADIUS = 1.8;

/** Detect WebGL availability so we can fall back to the 2D SVG graph. */
const hasWebGL = (): boolean => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl') || canvas.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
};

/** Distribute modules on a Fibonacci sphere — even coverage, no poles. */
const computeNodePositions = (modules: ConverterModule[]): NodePos[] => {
  const idsWithEdges = new Set<string>();
  for (const e of EDGES) {
    idsWithEdges.add(e.from);
    idsWithEdges.add(e.to);
  }
  // Modules with edges cluster near the "top" of the sphere so the most
  // connected nodes sit together visually.
  const sorted = [...modules].sort((a, b) => {
    const ae = idsWithEdges.has(a.id) ? 0 : 1;
    const be = idsWithEdges.has(b.id) ? 0 : 1;
    return ae - be;
  });
  const n = sorted.length;
  if (n === 0) return [];
  const phi = Math.PI * (3 - Math.sqrt(5)); // golden angle
  return sorted.map((mod, i) => {
    const y = n === 1 ? 0 : 1 - (i / (n - 1)) * 2; // 1 → -1
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    return {
      id: mod.id,
      position: [
        Math.cos(theta) * r * SPHERE_RADIUS,
        y * SPHERE_RADIUS,
        Math.sin(theta) * r * SPHERE_RADIUS,
      ],
      color: CATEGORY_COLOR[mod.category] ?? '#6366f1',
      label: mod.title,
      category: mod.category,
    };
  });
};

/** Sample a quadratic bezier curve into N points for <Line>. */
const sampleBezier = (
  from: [number, number, number],
  to: [number, number, number],
  segments = 24,
): [number, number, number][] => {
  // Control point pulled toward the origin so edges "hug" the Nexus hub.
  const ctrl: [number, number, number] = [
    (from[0] + to[0]) * 0.15,
    (from[1] + to[1]) * 0.15,
    (from[2] + to[2]) * 0.15,
  ];
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    pts.push([
      u * u * from[0] + 2 * u * t * ctrl[0] + t * t * to[0],
      u * u * from[1] + 2 * u * t * ctrl[1] + t * t * to[1],
      u * u * from[2] + 2 * u * t * ctrl[2] + t * t * to[2],
    ]);
  }
  return pts;
};

// ----- 3D primitives ---------------------------------------------------------

interface NodeProps {
  node: NodePos;
  hovered: boolean;
  highlighted: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

const Node = ({ node, hovered, highlighted, onHover, onSelect }: NodeProps) => {
  const meshRef = useRef<THREE.Mesh>(null);
  // Gentle per-node bob so the sphere feels alive without being distracting.
  useFrame((state) => {
    if (!meshRef.current) return;
    const t = state.clock.elapsedTime;
    meshRef.current.position.y =
      node.position[1] + Math.sin(t * 0.8 + node.position[0]) * 0.03;
  });
  return (
    <group position={node.position}>
      <mesh
        ref={meshRef}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(node.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHover(null);
          document.body.style.cursor = 'default';
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node.id);
        }}
      >
        <sphereGeometry args={[hovered ? 0.13 : 0.1, 24, 24]} />
        <meshStandardMaterial
          color={node.color}
          emissive={node.color}
          emissiveIntensity={hovered ? 1.2 : highlighted ? 0.7 : 0.35}
          transparent
          opacity={highlighted ? 1 : 0.35}
          roughness={0.35}
          metalness={0.2}
        />
      </mesh>
      {/* Outer halo ring — visible on hover/highlight. */}
      {(hovered || highlighted) && (
        <mesh>
          <sphereGeometry args={[hovered ? 0.2 : 0.16, 16, 16]} />
          <meshBasicMaterial
            color={node.color}
            transparent
            opacity={hovered ? 0.25 : 0.12}
            side={THREE.BackSide}
          />
        </mesh>
      )}
      {hovered && (
        <Html distanceFactor={6} position={[0, 0.22, 0]} center>
          <div
            className="whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-md"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
              pointerEvents: 'none',
            }}
          >
            {node.label}
          </div>
        </Html>
      )}
    </group>
  );
};

interface EdgeProps {
  from: [number, number, number];
  to: [number, number, number];
  highlighted: boolean;
  dimmed: boolean;
}

const Edge = ({ from, to, highlighted, dimmed }: EdgeProps) => {
  const points = useMemo(() => sampleBezier(from, to), [from, to]);
  return (
    <Line
      points={points}
      color={highlighted ? '#6366f1' : '#64748b'}
      lineWidth={highlighted ? 2 : 1}
      transparent
      opacity={highlighted ? 0.9 : dimmed ? 0.08 : 0.35}
    />
  );
};

/** Central Nexus hub — slow-rotating glowing core. */
const Hub = ({ reduced }: { reduced: boolean }) => {
  const ref = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current && !reduced) ref.current.rotation.y += delta * 0.3;
    if (ringRef.current && !reduced) ringRef.current.rotation.x += delta * 0.15;
  });
  return (
    <group>
      <mesh ref={ref}>
        <sphereGeometry args={[0.28, 32, 32]} />
        <meshStandardMaterial
          color="#6366f1"
          emissive="#6366f1"
          emissiveIntensity={1.4}
          roughness={0.2}
          metalness={0.4}
        />
      </mesh>
      {/* Tilted halo ring around the hub. */}
      <mesh ref={ringRef} rotation={[Math.PI / 3, 0, 0]}>
        <torusGeometry args={[0.5, 0.012, 12, 64]} />
        <meshBasicMaterial color="#6366f1" transparent opacity={0.55} />
      </mesh>
    </group>
  );
};

/** Ambient particle field — 200 sprites drifting on a larger sphere. */
const ParticleField = ({ reduced }: { reduced: boolean }) => {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const count = 200;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 2.6 + Math.random() * 1.2;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      arr[i * 3 + 2] = r * Math.cos(phi);
    }
    return arr;
  }, []);
  useFrame((_, delta) => {
    if (ref.current && !reduced) ref.current.rotation.y += delta * 0.05;
  });
  return (
    <Points ref={ref} positions={positions} stride={3} frustumCulled={false}>
      <PointMaterial
        transparent
        color="#8b5cf6"
        size={0.035}
        sizeAttenuation
        depthWrite={false}
      />
    </Points>
  );
};

// ----- Scene wrapper ---------------------------------------------------------

interface SceneProps {
  modules: ConverterModule[];
  onSelectModule: (id: string) => void;
  reduced: boolean;
}

const Scene = ({ modules, onSelectModule, reduced }: SceneProps) => {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState<string | null>(null);

  const nodes = useMemo(() => computeNodePositions(modules), [modules]);
  const nodeById = useMemo(() => {
    const m = new Map<string, NodePos>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const visibleEdges = useMemo(
    () => EDGES.filter((e) => nodeById.has(e.from) && nodeById.has(e.to)),
    [nodeById],
  );

  // IDs connected to the hovered node — used to highlight edges + dim others.
  const highlightedIds = useMemo(() => {
    if (!hovered) return null;
    const set = new Set<string>([hovered]);
    for (const e of visibleEdges) {
      if (e.from === hovered) set.add(e.to);
      if (e.to === hovered) set.add(e.from);
    }
    return set;
  }, [hovered, visibleEdges]);

  return (
    <>
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 0, 0]} intensity={3} color="#6366f1" />
      <pointLight position={[3, 3, 3]} intensity={0.6} color="#8b5cf6" />
      <Hub reduced={reduced} />
      {nodes.map((n) => (
        <Node
          key={n.id}
          node={n}
          hovered={hovered === n.id}
          highlighted={!highlightedIds || highlightedIds.has(n.id)}
          onHover={setHovered}
          onSelect={onSelectModule}
        />
      ))}
      {visibleEdges.map((edge, i) => {
        const from = nodeById.get(edge.from)!.position;
        const to = nodeById.get(edge.to)!.position;
        const isHighlighted =
          highlightedIds !== null &&
          highlightedIds.has(edge.from) &&
          highlightedIds.has(edge.to);
        return (
          <Edge
            key={`edge-${i}`}
            from={from}
            to={to}
            highlighted={isHighlighted}
            dimmed={highlightedIds !== null && !isHighlighted}
          />
        );
      })}
      <ParticleField reduced={reduced} />
      <OrbitControls
        enablePan={false}
        enableZoom
        minDistance={3}
        maxDistance={7}
        autoRotate={!reduced}
        autoRotateSpeed={0.4}
        enableDamping
        dampingFactor={0.08}
      />
      <EffectComposer>
        <Bloom
          intensity={reduced ? 0.3 : 0.9}
          luminanceThreshold={0.25}
          luminanceSmoothing={0.9}
          mipmapBlur
        />
      </EffectComposer>
      {/* sr-only label for screen readers — the 3D canvas is not accessible. */}
      <Html position={[0, -2.4, 0]} center>
        <span className="sr-only">
          {t('home.ecosystemTitle')} — {modules.length} {t('home.modules')}
        </span>
      </Html>
    </>
  );
};

// ----- Public component with WebGL fallback ----------------------------------

export default function ModuleGraph3D({
  modules,
  onSelectModule,
}: ModuleGraphProps) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  // Respect reduced-motion users and WebGL-less environments by falling back
  // to the 2D SVG graph. The check runs once on mount; if WebGL is available
  // we render the 3D scene, otherwise the 2D SVG with the same props.
  const webglAvailable = useMemo(() => hasWebGL() && !reduced, [reduced]);

  if (!webglAvailable) {
    return <ModuleGraph modules={modules} onSelectModule={onSelectModule} />;
  }

  return (
    <div
      className="relative flex flex-col items-center gap-3 rounded-[var(--radius-xl)] border p-3"
      style={{
        borderColor: 'var(--color-border-subtle)',
        backgroundColor: 'var(--color-surface)',
      }}
    >
      <div className="h-[380px] w-full">
        <Canvas
          camera={{ position: [0, 1.2, 4.5], fov: 50 }}
          dpr={[1, 2]}
          gl={{ alpha: true, antialias: true }}
          style={{ background: 'transparent' }}
        >
          <Scene
            modules={modules}
            onSelectModule={onSelectModule}
            reduced={reduced}
          />
        </Canvas>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px]">
        {(
          [
            'image',
            'video',
            'audio',
            'pdf',
            'document',
            'encode',
            'developer',
            'text',
            'calc',
            'archive',
            'utility',
            'launcher',
          ] as ModuleCategory[]
        ).map((cat) => (
          <span
            key={cat}
            className="flex items-center gap-1"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: CATEGORY_COLOR[cat] }}
            />
            {t(`nav.${cat}`)}
          </span>
        ))}
      </div>
    </div>
  );
}

// Re-export so existing importers of ModuleGraph2D's shared types keep working.
export type { GraphEdge } from './ModuleGraph';

// Suppress unused-import lint for ReactNode — kept for future <Html> children typing.
export type { ReactNode };
