import type { ModuleEdge, ModuleNode } from './types';
import { getModuleDef } from './moduleRegistry';

// src/modules/workflows/dagEngine.ts
// Lightweight DAG execution engine. Given a workflow graph (nodes + edges),
// resolves input values for each node, runs them in topological order, and
// reports progress / errors back to the caller.
//
// Why hand-rolled instead of pulling a library?
//   • Nexus workflows are pure dataflow (file paths in → file paths out), no
//     control flow / loops / branches at MVP. A 150-line Kahn-algorithm
//     topological sort + parallel-ready scheduler is plenty.
//   • n8n / Windmill engines are server-side and tightly coupled to their
//     execution models; bringing them in would balloon the bundle.
//   • React Flow v12 ships `useNodesData` / `useUpdateNodeData` hooks for
//     client-side data flow — we lean on those for live UI updates and use
//     this engine only for the actual run.
//
// Safety:
//   • Cycle detection up-front (throws `CycleError`).
//   • Unconnected required inputs are reported but skipped (not fatal).
//   • A node failure halts the run and bubbles the error.

export class CycleError extends Error {
  readonly cycleNodes: string[];
  constructor(cycleNodes: string[]) {
    super(`Workflow contains a cycle: ${cycleNodes.join(' → ')}`);
    this.name = 'CycleError';
    this.cycleNodes = cycleNodes;
  }
}

export interface RunProgress {
  nodeId: string;
  status: 'running' | 'success' | 'error';
  progress: number;
  message?: string;
  outputs?: Record<string, unknown>;
}

export interface RunResult {
  ok: boolean;
  /** Node id that failed, if any. */
  failedNodeId?: string;
  /** Error message from the failed node. */
  error?: string;
  /** Final output values per node (only successful nodes appear). */
  outputs: Record<string, Record<string, unknown>>;
}

export interface RunOptions {
  /** Called whenever a node changes state. UIs use this to update the canvas. */
  onProgress?: (p: RunProgress) => void;
  /** AbortSignal — when aborted, the engine stops scheduling new nodes. */
  signal?: AbortSignal;
}

/** Detect cycles via DFS. Throws CycleError with the offending node ids. */
const detectCycle = (nodes: ModuleNode[], edges: ModuleEdge[]): void => {
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source)!.push(e.target);
  }

  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  for (const id of adj.keys()) color.set(id, WHITE);
  const stack: string[] = [];

  const dfs = (u: string): boolean => {
    color.set(u, GRAY);
    stack.push(u);
    for (const v of adj.get(u) ?? []) {
      if (color.get(v) === GRAY) {
        // Found a back edge — extract the cycle from the stack.
        const idx = stack.indexOf(v);
        throw new CycleError([...stack.slice(idx), v]);
      }
      if (color.get(v) === WHITE && dfs(v)) return true;
    }
    stack.pop();
    color.set(u, BLACK);
    return false;
  };

  for (const id of adj.keys()) {
    if (color.get(id) === WHITE) dfs(id);
  }
};

/** Kahn's algorithm — returns node ids in execution order. */
const topoSort = (nodes: ModuleNode[], edges: ModuleEdge[]): string[] => {
  const inDeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    inDeg.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    adj.get(e.source)!.push(e.target);
    inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
  }
  const queue: string[] = [];
  for (const [id, deg] of inDeg) if (deg === 0) queue.push(id);
  const order: string[] = [];
  while (queue.length > 0) {
    const u = queue.shift()!;
    order.push(u);
    for (const v of adj.get(u) ?? []) {
      const next = (inDeg.get(v) ?? 0) - 1;
      inDeg.set(v, next);
      if (next === 0) queue.push(v);
    }
  }
  return order;
};

/**
 * Collect incoming values for every input port of `nodeId`. Edges that target
 * the same input port are merged into an array (multiple-input support).
 */
const resolveInputs = (
  nodeId: string,
  edges: ModuleEdge[],
  nodeOutputs: Map<string, Record<string, unknown>>,
): Record<string, unknown | unknown[]> => {
  // group incoming edges by target handle (port id). React Flow's Edge
  // types `sourceHandle`/`targetHandle` as `string | null | undefined`;
  // we normalise both to `string | null` so the Map shape stays narrow.
  const byPort = new Map<
    string,
    { source: string; sourceHandle: string | null }[]
  >();
  for (const e of edges) {
    if (e.target !== nodeId) continue;
    const targetKey = e.targetHandle ?? '';
    const arr = byPort.get(targetKey) ?? [];
    arr.push({
      source: e.source,
      sourceHandle: e.sourceHandle ?? null,
    });
    byPort.set(targetKey, arr);
  }

  const out: Record<string, unknown | unknown[]> = {};
  for (const [portId, conns] of byPort) {
    const values = conns
      .map((c) => {
        const srcOutputs = nodeOutputs.get(c.source);
        if (!srcOutputs) return undefined;
        const key = c.sourceHandle ?? '';
        return srcOutputs[key];
      })
      .filter((v) => v !== undefined && v !== null);
    // If the port received a single value, unwrap; if multiple, keep the
    // array — the ModuleDef.execute decides via its PortDef.multiple flag.
    out[portId] = values.length === 1 ? values[0] : values;
  }
  return out;
};

/**
 * Run a workflow graph to completion (or first error). Node `execute` is
 * awaited sequentially — MVP doesn't parallelise independent branches to keep
 * progress reporting simple and predictable.
 */
export const runWorkflow = async (
  nodes: ModuleNode[],
  edges: ModuleEdge[],
  options: RunOptions = {},
): Promise<RunResult> => {
  detectCycle(nodes, edges);
  const order = topoSort(nodes, edges);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const nodeOutputs = new Map<string, Record<string, unknown>>();
  const { onProgress, signal } = options;

  for (const nodeId of order) {
    if (signal?.aborted) {
      return { ok: false, error: 'Aborted', outputs: Object.fromEntries(nodeOutputs) };
    }
    const node = nodeById.get(nodeId);
    if (!node) continue;
    const def = getModuleDef(node.data.moduleType);
    if (!def) {
      onProgress?.({
        nodeId,
        status: 'error',
        progress: 0,
        message: `Unknown module type: ${node.data.moduleType}`,
      });
      return {
        ok: false,
        failedNodeId: nodeId,
        error: `Unknown module type: ${node.data.moduleType}`,
        outputs: Object.fromEntries(nodeOutputs),
      };
    }

    onProgress?.({ nodeId, status: 'running', progress: 0 });
    try {
      const inputs = resolveInputs(nodeId, edges, nodeOutputs);
      const outputs = await def.execute({
        inputs,
        params: node.data.params ?? {},
        nodeId,
        onProgress: (ratio, message) =>
          onProgress?.({ nodeId, status: 'running', progress: ratio, message }),
      });
      nodeOutputs.set(nodeId, outputs);
      onProgress?.({ nodeId, status: 'success', progress: 1, outputs });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onProgress?.({ nodeId, status: 'error', progress: 0, message });
      return {
        ok: false,
        failedNodeId: nodeId,
        error: message,
        outputs: Object.fromEntries(nodeOutputs),
      };
    }
  }

  return { ok: true, outputs: Object.fromEntries(nodeOutputs) };
};
