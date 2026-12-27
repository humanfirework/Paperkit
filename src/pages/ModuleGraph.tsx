import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { ConverterModule, ModuleCategory } from '../registry/definition';

// src/pages/ModuleGraph.tsx
// A small SVG ecosystem graph shown on the Home page. Modules are arranged
// on a circle around the central "Nexus" hub; edges represent typical
// workflow relationships (e.g. video-to-audio → player, image-converter →
// pdf-tools). Hovering a node highlights its direct connections.
//
// The graph is intentionally lightweight — pure SVG, no force-directed
// simulation. Positions are precomputed once per render from the module
// list so the layout stays stable as nodes are added/removed.

export interface ModuleGraphProps {
  modules: ConverterModule[];
  onSelectModule: (id: string) => void;
}

export interface GraphEdge {
  from: string;
  to: string;
  /** Workflow label shown when both endpoints are highlighted. */
  label?: string;
}

// Curated relationships — these mirror real user workflows where the output
// of one module naturally feeds into another. Keep the list short and
// meaningful; the graph is for orientation, not exhaustiveness.
export const EDGES: GraphEdge[] = [
  { from: 'image-converter', to: 'image-compressor', label: '压缩' },
  { from: 'image-converter', to: 'pdf-tools', label: '转 PDF' },
  { from: 'image-converter', to: 'gif-studio', label: '转 GIF' },
  { from: 'video-converter', to: 'video-to-audio', label: '提取音频' },
  { from: 'video-converter', to: 'video-to-gif', label: '转 GIF' },
  { from: 'video-converter', to: 'video-thumbnailer', label: '截帧' },
  { from: 'video-to-audio', to: 'audio-converter', label: '转码' },
  { from: 'audio-converter', to: 'ncm-decryptor', label: '解密' },
  { from: 'mpkg-extractor', to: 'video-converter', label: '解包' },
  { from: 'archive', to: 'image-converter', label: '解压' },
  { from: 'subtitle-converter', to: 'video-converter', label: '字幕' },
  { from: 'color-extractor', to: 'image-converter', label: '取色' },
  { from: 'qr-tools', to: 'image-converter', label: '生成图' },
  { from: 'base64-converter', to: 'image-converter', label: '解码' },
  { from: 'gif-studio', to: 'video-to-gif', label: 'GIF 工作流' },
];

export const CATEGORY_COLOR: Record<ModuleCategory, string> = {
  launcher: '#4a7bd8',
  image: '#3e8e7e',
  video: '#7a6bc4',
  audio: '#4f9aa6',
  pdf: '#b54e4e',
  encode: '#3f8a6e',
  text: '#7a6bc4',
  document: '#b07c3e',
  archive: '#b06a6a',
  player: '#5e6bc0',
  utility: '#8a715c',
  developer: '#5a6fa8',
  calc: '#9a8b45',
};

interface NodePosition {
  id: string;
  x: number;
  y: number;
  color: string;
  label: string;
  category: ModuleCategory;
}

const SIZE = 280;
const CENTER = SIZE / 2;
const RADIUS = 110;

export default function ModuleGraph({ modules, onSelectModule }: ModuleGraphProps) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState<string | null>(null);

  // Precompute node positions on a circle. Modules with edges come first so
  // they cluster near the top of the ring (more visible).
  const nodes = useMemo<NodePosition[]>(() => {
    const idsWithEdges = new Set<string>();
    for (const e of EDGES) {
      idsWithEdges.add(e.from);
      idsWithEdges.add(e.to);
    }
    const sorted = [...modules].sort((a, b) => {
      const ae = idsWithEdges.has(a.id) ? 0 : 1;
      const be = idsWithEdges.has(b.id) ? 0 : 1;
      return ae - be;
    });
    const total = sorted.length;
    if (total === 0) return [];
    return sorted.map((mod, i) => {
      // Start at -90deg (top) and walk clockwise.
      const angle = -Math.PI / 2 + (i / total) * Math.PI * 2;
      return {
        id: mod.id,
        x: CENTER + Math.cos(angle) * RADIUS,
        y: CENTER + Math.sin(angle) * RADIUS,
        color: CATEGORY_COLOR[mod.category] ?? '#6366f1',
        label: t(`modules.${mod.id}.title`, mod.title),
        category: mod.category,
      };
    });
  }, [modules, t]);

  const nodeById = useMemo(() => {
    const m = new Map<string, NodePosition>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  // Edges that have both endpoints present in the current module set.
  const visibleEdges = useMemo(
    () => EDGES.filter((e) => nodeById.has(e.from) && nodeById.has(e.to)),
    [nodeById],
  );

  // IDs connected to the hovered node (for highlight).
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
    <div
      className="relative flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border p-4"
      style={{
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface)',
      }}
    >
      <div className="flex w-full items-center justify-between">
        <div>
          <div
            className="text-[12px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            {t('home.ecosystem')}
          </div>
          <div
            className="text-[13px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            {t('home.ecosystemTitle')}
          </div>
        </div>
        <div
          className="text-[11px]"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {modules.length} {t('home.modules')}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="h-[260px] w-[260px]"
        style={{ overflow: 'visible' }}
      >
        {/* Concentric guide rings */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={1}
          strokeDasharray="2 4"
          opacity={0.5}
        />
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS * 0.45}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={1}
          strokeDasharray="2 4"
          opacity={0.3}
        />

        {/* Center hub */}
        <circle
          cx={CENTER}
          cy={CENTER}
          r={14}
          fill="var(--color-accent)"
          opacity={0.18}
        />
        <circle
          cx={CENTER}
          cy={CENTER}
          r={8}
          fill="var(--color-accent)"
        />
        <text
          x={CENTER}
          y={CENTER + 4}
          textAnchor="middle"
          fontSize={8}
          fill="var(--color-accent-contrast)"
          fontWeight={700}
        >
          N
        </text>

        {/* Edges — drawn as quadratic bezier curves through the center to
            visually express that modules communicate via the Nexus hub. */}
        {visibleEdges.map((edge, i) => {
          const from = nodeById.get(edge.from)!;
          const to = nodeById.get(edge.to)!;
          const isHighlighted =
            highlightedIds &&
            highlightedIds.has(edge.from) &&
            highlightedIds.has(edge.to);
          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          // Bend the curve toward the center for a hub-and-spoke look.
          const ctrlX = CENTER + (midX - CENTER) * 0.3;
          const ctrlY = CENTER + (midY - CENTER) * 0.3;
          return (
            <motion.path
              key={`edge-${i}`}
              d={`M ${from.x} ${from.y} Q ${ctrlX} ${ctrlY} ${to.x} ${to.y}`}
              fill="none"
              stroke={isHighlighted ? 'var(--color-accent)' : 'var(--color-border)'}
              strokeWidth={isHighlighted ? 1.6 : 1}
              opacity={isHighlighted ? 0.9 : highlightedIds ? 0.15 : 0.5}
              initial={false}
              animate={{ opacity: isHighlighted ? 0.9 : highlightedIds ? 0.15 : 0.5 }}
              transition={{ duration: 0.18 }}
            />
          );
        })}

        {/* Spokes from each node to the center — visualises "registered with Nexus". */}
        {nodes.map((n) => {
          const isHighlighted = !highlightedIds || highlightedIds.has(n.id);
          return (
            <line
              key={`spoke-${n.id}`}
              x1={n.x}
              y1={n.y}
              x2={CENTER}
              y2={CENTER}
              stroke="var(--color-border)"
              strokeWidth={0.5}
              opacity={isHighlighted ? 0.4 : 0.1}
            />
          );
        })}

        {/* Nodes */}
        {nodes.map((n) => {
          const isHovered = hovered === n.id;
          const isHighlighted = !highlightedIds || highlightedIds.has(n.id);
          return (
            <g
              key={n.id}
              transform={`translate(${n.x} ${n.y})`}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHovered(n.id)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelectModule(n.id)}
            >
              <circle
                r={isHovered ? 7 : 5}
                fill={n.color}
                opacity={isHighlighted ? 1 : 0.25}
                style={{ transition: 'r 0.15s, opacity 0.15s' }}
              />
              <circle
                r={isHovered ? 11 : 9}
                fill="none"
                stroke={n.color}
                strokeWidth={1}
                opacity={isHovered ? 0.5 : 0}
                style={{ transition: 'r 0.15s, opacity 0.15s' }}
              />
              {isHovered && (
                <g>
                  <rect
                    x={-40}
                    y={14}
                    width={80}
                    height={16}
                    rx={4}
                    fill="var(--color-surface)"
                    stroke="var(--color-border)"
                  />
                  <text
                    x={0}
                    y={25}
                    textAnchor="middle"
                    fontSize={9}
                    fill="var(--color-text)"
                    fontWeight={600}
                  >
                    {n.label.length > 12 ? n.label.slice(0, 11) + '…' : n.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px]">
        {(
          ['image', 'video', 'audio', 'pdf', 'document', 'encode', 'developer', 'text', 'calc', 'archive', 'utility', 'launcher'] as ModuleCategory[]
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
