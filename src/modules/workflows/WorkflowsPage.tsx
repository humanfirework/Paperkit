import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Handle,
  type NodeProps,
  type OnConnect,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertCircle,
  CheckCircle2,
  CircleDot,
  Loader2,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Workflow as WorkflowIcon,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isTauriRuntime, open as tauriOpen } from '../../lib/dialog';
import { saveBlob } from '../../lib/saveBlob';
import { getModuleDef, getAllModuleDefs } from './moduleRegistry';
import { WORKFLOW_TEMPLATES, type WorkflowTemplate } from './templates';
import { isAssignable, PORT_COLOR, PORT_LABEL } from './portCompatibility';
import { runWorkflow, type RunProgress } from './dagEngine';
import type {
  ModuleDef,
  ModuleEdge,
  ModuleNode,
  ModuleNodeData,
  ParamDef,
  PortDef,
  WorkflowDoc,
} from './types';

// src/modules/workflows/WorkflowsPage.tsx
// Visual node-based workflow editor (React Flow v12). Replaces the former
// PlaceholderPage with a real canvas:
//   • Left palette — grouped ModuleDef list, click or drag to add a node
//   • Center canvas — React Flow with typed Handles + isValidConnection
//   • Right inspector — when a node is selected, renders a form from its
//     ParamDef[] (string/number/boolean/select/path)
//   • Top toolbar — Run / Save / Load / Clear; surfaces per-node status
//     (idle/running/success/error) and a live run log
//
// State model:
//   • nodes/edges live in React Flow's own state hooks (useNodesState /
//     useEdgesState) so the canvas re-renders on every change
//   • The DAG engine receives a snapshot of nodes/edges when Run is clicked
//     and reports progress back via onProgress, which we splice back into
//     the matching node's `data.status`/`data.progress`
//   • Persistence is plain JSON (WorkflowDoc) — loadable from disk via the
//     Tauri file dialog so workflows are shareable across machines

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const CATEGORY_LABEL: Record<string, string> = {
  io: '输入/输出',
  image: '图片',
  pdf: 'PDF',
  gif: 'GIF',
  video: '视频',
  audio: '音频',
  subtitle: '字幕',
};

const STATUS_COLOR: Record<ModuleNodeData['status'], string> = {
  idle: 'var(--color-text-subtle)',
  running: 'var(--color-accent)',
  success: 'var(--color-success)',
  error: 'var(--color-error)',
};

const STATUS_ICON: Record<ModuleNodeData['status'], typeof CheckCircle2> = {
  idle: CircleDot,
  running: Loader2,
  success: CheckCircle2,
  error: AlertCircle,
};

let nodeIdCounter = 0;
const nextNodeId = (): string => {
  nodeIdCounter += 1;
  return `node-${Date.now().toString(36)}-${nodeIdCounter}`;
};

const DRAFT_KEY = 'paperkit-workflow-draft';

/** Build an initial ModuleNode from a ModuleDef at a given position. */
const buildNode = (def: ModuleDef, position: { x: number; y: number }): ModuleNode => ({
  id: nextNodeId(),
  type: 'module',
  position,
  data: {
    moduleType: def.type,
    params: def.params.reduce<Record<string, unknown>>((acc, p) => {
      if (p.default !== undefined) acc[p.id] = p.default;
      return acc;
    }, {}),
    status: 'idle',
    progress: 0,
    label: def.name,
  },
});

// ---------------------------------------------------------------------------
// Custom node component (declared OUTSIDE the parent to avoid re-creation
// per render — React Flow throws a warning otherwise)
// ---------------------------------------------------------------------------

interface ModuleNodeViewProps extends NodeProps<ModuleNode> {}

const ModuleNodeView = ({ data, selected }: ModuleNodeViewProps) => {
  const def = getModuleDef(data.moduleType);
  if (!def) {
    return (
      <div
        className="rounded-md border px-3 py-2 text-[12px]"
        style={{
          borderColor: 'var(--color-error)',
          color: 'var(--color-error)',
          backgroundColor: 'var(--color-surface)',
        }}
      >
        未知节点类型: {data.moduleType}
      </div>
    );
  }

  const StatusIcon = STATUS_ICON[data.status];
  const isRunning = data.status === 'running';

  return (
    <div
      className="relative min-w-[180px] rounded-[var(--radius-md)] border px-3 py-2 shadow-[var(--shadow-md)] glass-subtle"
      style={{
        borderColor: selected ? 'var(--color-accent)' : 'var(--color-border)',
      }}
    >
      {/* Header: icon + name + status */}
      <div className="mb-1 flex items-center gap-2">
        <WorkflowIcon size={13} color={STATUS_COLOR[data.status]} />
        <span
          className="min-w-0 flex-1 truncate text-[12px] font-semibold"
          style={{ color: 'var(--color-text)' }}
        >
          {data.label ?? def.name}
        </span>
        <StatusIcon
          size={12}
          style={{ color: STATUS_COLOR[data.status] }}
          className={isRunning ? 'animate-spin' : ''}
        />
      </div>

      {/* Description (truncated) */}
      {def.description && (
        <div
          className="mb-1 line-clamp-1 text-[10px]"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {def.description}
        </div>
      )}

      {/* Progress bar (only while running) */}
      {isRunning && (
        <div
          className="mb-1 h-1 overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--color-surface-3)' }}
        >
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${Math.round(data.progress * 100)}%`,
              backgroundColor: 'var(--color-accent)',
            }}
          />
        </div>
      )}

      {/* Inputs (left side handles) */}
      {def.inputs.length > 0 && (
        <div className="mt-1 space-y-0.5">
          {def.inputs.map((port) => (
            <PortRow key={port.id} port={port} kind="input" />
          ))}
        </div>
      )}

      {/* Outputs (right side handles) */}
      {def.outputs.length > 0 && (
        <div className="mt-1 space-y-0.5">
          {def.outputs.map((port) => (
            <PortRow key={port.id} port={port} kind="output" />
          ))}
        </div>
      )}

      {/* Last error / message */}
      {data.message && data.status === 'error' && (
        <div
          className="mt-1 line-clamp-2 text-[10px]"
          style={{ color: 'var(--color-error)' }}
        >
          {data.message}
        </div>
      )}
    </div>
  );
};

interface PortRowProps {
  port: PortDef;
  kind: 'input' | 'output';
}

const PortRow = ({ port, kind }: PortRowProps) => {
  const color = PORT_COLOR[port.type];
  const isInput = kind === 'input';
  return (
    <div
      className="relative flex items-center gap-1.5 text-[10px]"
      style={{ color: 'var(--color-text-muted)' }}
    >
      {isInput && (
        <Handle
          type="target"
          position={Position.Left}
          id={port.id}
          isConnectable
          style={{
            background: color,
            width: 10,
            height: 10,
            border: '2px solid var(--color-surface)',
            left: -13,
          }}
        />
      )}
      <span
        className="px-1 rounded"
        style={{
          color: 'var(--color-text-muted)',
          backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
        }}
      >
        {port.label}
      </span>
      <span style={{ color: 'var(--color-text-subtle)' }}>
        {PORT_LABEL[port.type]}
      </span>
      {!isInput && (
        <Handle
          type="source"
          position={Position.Right}
          id={port.id}
          isConnectable
          style={{
            background: color,
            width: 10,
            height: 10,
            border: '2px solid var(--color-surface)',
            right: -13,
          }}
        />
      )}
    </div>
  );
};

// nodeTypes must be defined outside the component to prevent re-creation.
const NODE_TYPES = { module: ModuleNodeView };

// ---------------------------------------------------------------------------
// Inspector (right panel) — renders a form from a ModuleDef's ParamDef[]
// ---------------------------------------------------------------------------

interface InspectorProps {
  node: ModuleNode;
  onChange: (nodeId: string, params: Record<string, unknown>) => void;
  onClose: () => void;
}

const ParamControl = ({
  param,
  value,
  onChange,
}: {
  param: ParamDef;
  value: unknown;
  onChange: (v: unknown) => void;
}) => {
  const baseStyle = {
    borderColor: 'var(--color-border)',
    backgroundColor: 'var(--color-surface-2)',
    color: 'var(--color-text)',
  };
  switch (param.type) {
    case 'number':
      return (
        <input
          type="number"
          value={typeof value === 'number' ? value : Number(value ?? param.default ?? 0)}
          min={param.min}
          max={param.max}
          step={param.step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full rounded border px-2 py-1 text-[12px] outline-none"
          style={baseStyle}
        />
      );
    case 'boolean':
      return (
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4"
        />
      );
    case 'select':
      return (
        <select
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded border px-2 py-1 text-[12px] outline-none"
          style={baseStyle}
        >
          {param.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    case 'path':
      return (
        <textarea
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          rows={2}
          placeholder={param.hint ?? '绝对路径'}
          className="w-full resize-none rounded border px-2 py-1 text-[12px] outline-none"
          style={baseStyle}
        />
      );
    case 'string':
    default:
      return (
        <input
          type="text"
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded border px-2 py-1 text-[12px] outline-none"
          style={baseStyle}
        />
      );
  }
};

const Inspector = ({ node, onChange, onClose }: InspectorProps) => {
  const { t } = useTranslation();
  const def = getModuleDef(node.data.moduleType);
  if (!def) return null;

  const setParam = (paramId: string, v: unknown) => {
    onChange(node.id, { ...node.data.params, [paramId]: v });
  };

  return (
    <aside
      className="flex w-[280px] shrink-0 flex-col border-l glass"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <div
        className="flex items-center justify-between border-b px-3 py-2"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="flex items-center gap-2">
          <WorkflowIcon size={14} color="var(--color-accent)" />
          <span
            className="text-[12px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            {def.name}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-[var(--color-surface-2)]"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <X size={12} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2">
        {def.description && (
          <p
            className="mb-3 text-[11px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {def.description}
          </p>
        )}

        <div className="space-y-3">
          {def.params.length === 0 && (
            <div
              className="text-[11px]"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              此节点无可配置参数。
            </div>
          )}
          {def.params.map((param) => (
            <div key={param.id}>
              <label
                className="mb-1 flex items-center gap-1 text-[11px] font-medium"
                style={{ color: 'var(--color-text-muted)' }}
              >
                {param.label}
                {param.required && (
                  <span style={{ color: 'var(--color-error)' }}>*</span>
                )}
              </label>
              <ParamControl
                param={param}
                value={node.data.params[param.id]}
                onChange={(v) => setParam(param.id, v)}
              />
              {param.hint && (
                <div
                  className="mt-0.5 text-[10px]"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  {param.hint}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Port summary */}
        <div className="mt-4 border-t pt-2" style={{ borderColor: 'var(--color-border)' }}>
          <div
            className="mb-1 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            端口
          </div>
          <div className="space-y-0.5 text-[10px]">
            {def.inputs.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-1.5"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: PORT_COLOR[p.type] }}
                />
                <span>{p.label}</span>
                <span style={{ color: 'var(--color-text-subtle)' }}>
                  {PORT_LABEL[p.type]}
                </span>
              </div>
            ))}
            {def.outputs.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-1.5"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: PORT_COLOR[p.type] }}
                />
                <span>{p.label}</span>
                <span style={{ color: 'var(--color-text-subtle)' }}>
                  {PORT_LABEL[p.type]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};

// ---------------------------------------------------------------------------
// Palette (left panel)
// ---------------------------------------------------------------------------

interface PaletteProps {
  onAdd: (def: ModuleDef) => void;
}

const Palette = ({ onAdd }: PaletteProps) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const all = getAllModuleDefs();
    const q = query.trim().toLowerCase();
    const filtered = q
      ? all.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            d.type.toLowerCase().includes(q) ||
            (d.description ?? '').toLowerCase().includes(q),
        )
      : all;
    const map = new Map<string, ModuleDef[]>();
    for (const d of filtered) {
      const arr = map.get(d.category) ?? [];
      arr.push(d);
      map.set(d.category, arr);
    }
    return map;
  }, [query]);

  return (
    <aside
      className="flex w-[220px] shrink-0 flex-col border-r glass"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <div
        className="border-b px-3 py-2"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div
          className="mb-1 text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {t('modules.workflows.title')}
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索节点…"
          className="w-full rounded border px-2 py-1 text-[11px] outline-none"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
          }}
        />
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {[...grouped.entries()].map(([cat, defs]) => (
          <div key={cat} className="mb-3">
            <div
              className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {CATEGORY_LABEL[cat] ?? cat}
            </div>
            <ul className="flex flex-col gap-0.5">
              {defs.map((def) => (
                <li key={def.type}>
                  <button
                    type="button"
                    onClick={() => onAdd(def)}
                    className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] transition-colors hover:bg-[var(--color-surface-2)]"
                    style={{ color: 'var(--color-text-muted)' }}
                  >
                    <Plus size={11} style={{ color: 'var(--color-accent)' }} />
                    <span className="min-w-0 flex-1 truncate">{def.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </aside>
  );
};

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function WorkflowsPage() {
  const { t } = useTranslation();
  const [nodes, setNodes, onNodesChange] = useNodesState<ModuleNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<ModuleEdge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const runLogRef = useRef<HTMLDivElement | null>(null);
  const loadFileRef = useRef<HTMLInputElement | null>(null);
  const [runLog, setRunLog] = useState<string[]>([]);

  // Restore the locally autosaved workflow once, then keep it in sync. This
  // makes the canvas survive navigation and app restarts even in the browser
  // preview, where there is no filesystem dialog.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const doc = JSON.parse(raw) as WorkflowDoc;
      if (doc.version !== 1 || !Array.isArray(doc.nodes)) return;
      setNodes(
        (doc.nodes as ModuleNode[]).map((n) => ({
          ...n,
          data: {
            ...n.data,
            status: 'idle',
            progress: 0,
            message: undefined,
          },
        })),
      );
      setEdges((doc.edges ?? []) as ModuleEdge[]);
    } catch {
      // ignore malformed drafts
    }
  }, [setNodes, setEdges]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const doc: WorkflowDoc = {
          version: 1,
          name: 'workflow',
          nodes,
          edges,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(doc));
      } catch {
        // storage may be unavailable
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [nodes, edges]);

  // Auto-fail invalid connections at the React Flow layer — mirrors the
  // port compatibility table from portCompatibility.ts so users can't wire
  // an `image` output into a `pdf` input.
  const isValidConnection = useCallback(
    (conn: {
      source: string;
      target: string;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }): boolean => {
      const srcNode = nodes.find((n) => n.id === conn.source);
      const tgtNode = nodes.find((n) => n.id === conn.target);
      if (!srcNode || !tgtNode) return false;
      const srcDef = getModuleDef(srcNode.data.moduleType);
      const tgtDef = getModuleDef(tgtNode.data.moduleType);
      if (!srcDef || !tgtDef) return false;
      const srcPort = srcDef.outputs.find((p) => p.id === conn.sourceHandle);
      const tgtPort = tgtDef.inputs.find((p) => p.id === conn.targetHandle);
      if (!srcPort || !tgtPort) return false;
      return isAssignable(srcPort.type, tgtPort.type);
    },
    [nodes],
  );

  const onConnect = useCallback<OnConnect>(
    (conn) => {
      setEdges((eds) =>
        addEdge(
          { ...conn, animated: true },
          eds,
        ) as ModuleEdge[],
      );
    },
    [setEdges],
  );

  // Add a node from the palette. New nodes stack vertically with enough
  // spacing that their handles are never hidden under the previous node —
  // the old 32px cascade covered every handle and made connecting feel
  // broken.
  const addNode = useCallback(
    (def: ModuleDef) => {
      const count = nodes.length;
      const node = buildNode(def, {
        x: 48,
        y: 40 + count * 220,
      });
      setNodes((ns) => [...ns, node]);
    },
    [nodes.length, setNodes],
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  // Load a starter graph: allocate fresh node ids, merge template params over
  // the module defaults, and remap index-based edges.
  const loadTemplate = useCallback(
    (template: WorkflowTemplate) => {
      const built: ModuleNode[] = [];
      const idByIndex = new Map<number, string>();
      template.nodes.forEach((item, index) => {
        const def = getModuleDef(item.type);
        if (!def) return;
        const node = buildNode(def, { x: item.x, y: item.y });
        const merged: ModuleNode = {
          ...node,
          data: {
            ...node.data,
            params: { ...node.data.params, ...(item.params ?? {}) },
          },
        };
        built.push(merged);
        idByIndex.set(index, merged.id);
      });
      const nextEdges = template.edges
        .map((edge, index): ModuleEdge | null => {
          const source = idByIndex.get(edge.from);
          const target = idByIndex.get(edge.to);
          if (!source || !target) return null;
          return {
            id: `tpl-${template.id}-${index}-${Date.now().toString(36)}`,
            source,
            target,
            sourceHandle: edge.fromPort,
            targetHandle: edge.toPort,
            animated: true,
          };
        })
        .filter((edge): edge is ModuleEdge => edge !== null);
      setNodes(built);
      setEdges(nextEdges);
      setSelectedNodeId(null);
      setRunLog([
        `📋 已载入示例「${template.name}」`,
        '在右侧填写文件路径，然后点击“运行”。',
      ]);
    },
    [setNodes, setEdges],
  );

  // Sync param edits from the inspector back into the node.
  const updateNodeParams = useCallback(
    (nodeId: string, params: Record<string, unknown>) => {
      setNodes((ns) =>
        ns.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, params } } : n,
        ),
      );
    },
    [setNodes],
  );

  // Clear status flags before a run so stale errors don't linger.
  const resetNodeStatus = useCallback(() => {
    setNodes((ns) =>
      ns.map((n) => ({
        ...n,
        data: { ...n.data, status: 'idle', progress: 0, message: undefined },
      })),
    );
  }, [setNodes]);

  const handleRun = useCallback(async () => {
    if (nodes.length === 0) return;
    setRunning(true);
    setRunLog([`▶ 开始运行工作流（${nodes.length} 个节点）`]);
    resetNodeStatus();

    const onProgress = (p: RunProgress) => {
      setNodes((ns) =>
        ns.map((n) =>
          n.id === p.nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  status: p.status,
                  progress: p.progress,
                  message: p.message,
                  outputs: p.outputs ?? n.data.outputs,
                },
              }
            : n,
        ),
      );
      setRunLog((log) => {
        const line = `[${p.status}] ${p.nodeId}${p.message ? ` — ${p.message}` : ''}`;
        return [...log, line];
      });
    };

    try {
      const result = await runWorkflow(nodes, edges, { onProgress });
      setRunLog((log) => [
        ...log,
        result.ok
          ? `✓ 工作流运行成功`
          : `✗ 工作流失败: ${result.error ?? '未知错误'}`,
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setRunLog((log) => [...log, `✗ 异常: ${message}`]);
    } finally {
      setRunning(false);
    }
  }, [nodes, edges, resetNodeStatus, setNodes]);

  // Export the workflow as JSON. saveBlob uses the native save dialog on
  // desktop and a normal download in the browser, so Save always responds.
  const handleSave = useCallback(async () => {
    try {
      const doc: WorkflowDoc = {
        version: 1,
        name: 'workflow',
        nodes,
        edges,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await saveBlob(
        new Blob([JSON.stringify(doc, null, 2)], {
          type: 'application/json',
        }),
        'workflow.json',
      );
      setRunLog((log) => [...log, '💾 工作流已导出']);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setRunLog((log) => [...log, `✗ 保存失败: ${message}`]);
    }
  }, [nodes, edges]);

  const loadDoc = useCallback(
    async (raw: string, label: string) => {
      const doc = JSON.parse(raw) as WorkflowDoc;
      if (doc.version !== 1 || !Array.isArray(doc.nodes)) {
        throw new Error('无效的工作流文件');
      }
      setNodes((doc.nodes as ModuleNode[]).map((n) => ({
        ...n,
        data: { ...n.data, status: 'idle', progress: 0, message: undefined },
      })));
      setEdges((doc.edges ?? []) as ModuleEdge[]);
      setSelectedNodeId(null);
      setRunLog((log) => [...log, `📂 已加载 ${label}`]);
    },
    [setNodes, setEdges],
  );

  // Load a workflow from disk (desktop) or a picked JSON file (browser).
  const handleLoad = useCallback(async () => {
    if (!isTauriRuntime()) {
      loadFileRef.current?.click();
      return;
    }
    try {
      const target = await tauriOpen({
        multiple: false,
        filters: [{ name: 'Workflow', extensions: ['json'] }],
      });
      if (!target || Array.isArray(target)) return;
      const { readTextFile } = await import('@tauri-apps/plugin-fs');
      await loadDoc(await readTextFile(target), target);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setRunLog((log) => [...log, `✗ 加载失败: ${message}`]);
    }
  }, [loadDoc]);

  const handleLoadFile = useCallback(
    async (file: File) => {
      try {
        await loadDoc(await file.text(), file.name);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setRunLog((log) => [...log, `✗ 加载失败: ${message}`]);
      }
    },
    [loadDoc],
  );

  const handleClear = useCallback(() => {
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setRunLog([]);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // storage may be unavailable
    }
  }, [setNodes, setEdges]);

  // Auto-scroll the run log to the bottom on new entries.
  useEffect(() => {
    if (runLogRef.current) {
      runLogRef.current.scrollTop = runLogRef.current.scrollHeight;
    }
  }, [runLog]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {/* ===== Toolbar ===== */}
      <div
        className="flex shrink-0 items-center gap-2 border-b px-3 py-2 glass"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="flex items-center gap-1.5">
          <WorkflowIcon size={14} color="var(--color-accent)" />
          <span
            className="text-[12px] font-semibold"
            style={{ color: 'var(--color-text)' }}
          >
            {t('modules.workflows.title')}
          </span>
          <span
            className="text-[10px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            · {nodes.length} 节点 · {edges.length} 连接
          </span>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={handleRun}
            disabled={running || nodes.length === 0}
            className="flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50"
            style={{
              borderColor: 'var(--color-accent)',
              color: 'var(--color-accent)',
              backgroundColor: 'var(--color-accent-soft)',
            }}
          >
            {running ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <Play size={11} />
            )}
            {running ? '运行中…' : '运行'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={nodes.length === 0}
            className="flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors disabled:opacity-50"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-surface-2)',
            }}
          >
            <Save size={11} />
            保存
          </button>
          <button
            type="button"
            onClick={handleLoad}
            className="flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-surface-2)',
            }}
          >
            <Upload size={11} />
            加载
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={nodes.length === 0 && edges.length === 0}
            className="flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors disabled:opacity-50"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-surface-2)',
            }}
          >
            <Trash2 size={11} />
            清空
          </button>
        </div>
      </div>

      {/* ===== Body: palette / canvas / inspector ===== */}
      <input
        ref={loadFileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadFile(f);
          e.target.value = '';
        }}
      />
      <div className="flex min-h-0 flex-1">
        <Palette onAdd={addNode} />

        <div
          className="relative flex min-w-0 flex-1 flex-col"
          style={{ backgroundColor: 'var(--color-bg)' }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            connectionMode={ConnectionMode.Loose}
            connectionRadius={34}
            nodeTypes={NODE_TYPES}
            onNodeClick={(_, n) => setSelectedNodeId(n.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
            proOptions={{ hideAttribution: true }}
            className="!h-full"
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={16}
              size={1}
              color="var(--color-border-subtle)"
            />
            <Controls
              showInteractive={false}
              className="!rounded !border !shadow-[var(--shadow-md)]"
            />
          </ReactFlow>

          {/* Empty canvas: offer starter templates instead of a blank grid. */}
          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
              <div
                className="pointer-events-auto w-full max-w-[560px] rounded-[var(--radius-lg)] border p-5"
                style={{
                  borderColor: 'var(--color-border-subtle)',
                  backgroundColor: 'var(--color-surface)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                <div className="mb-1 flex items-center gap-2">
                  <Sparkles size={15} color="var(--color-accent)" />
                  <span
                    className="text-[13px] font-semibold"
                    style={{ color: 'var(--color-text)' }}
                  >
                    {t('modules.workflows.startTitle')}
                  </span>
                </div>
                <p
                  className="mb-3 text-[11px] leading-relaxed"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  {t('modules.workflows.startHint')}
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {WORKFLOW_TEMPLATES.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => loadTemplate(template)}
                      className="rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors duration-150 hover:bg-[var(--color-hover)]"
                      style={{ borderColor: 'var(--color-border-subtle)' }}
                    >
                      <div
                        className="text-[12px] font-medium"
                        style={{ color: 'var(--color-text)' }}
                      >
                        {template.name}
                      </div>
                      <div
                        className="mt-0.5 text-[10px]"
                        style={{ color: 'var(--color-text-subtle)' }}
                      >
                        {template.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Run log (collapsible bottom drawer) */}
          {runLog.length > 0 && (
            <div
              ref={runLogRef}
              className="absolute inset-x-0 bottom-0 max-h-[160px] overflow-y-auto border-t px-3 py-2 text-[11px] font-mono"
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-sunken)',
                color: 'var(--color-text-muted)',
              }}
            >
              {runLog.map((line, i) => (
                <div
                  key={i}
                  style={{
                    color: line.startsWith('✗')
                      ? 'var(--color-error)'
                      : line.startsWith('✓')
                        ? 'var(--color-success)'
                        : 'var(--color-text-muted)',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>

        {selectedNode && (
          <Inspector
            node={selectedNode}
            onChange={updateNodeParams}
            onClose={() => setSelectedNodeId(null)}
          />
        )}
      </div>
    </div>
  );
}
