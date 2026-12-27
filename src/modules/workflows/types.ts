import type { Edge, Node } from '@xyflow/react';

// src/modules/workflows/types.ts
// Workflow data model. A workflow is a directed acyclic graph (DAG) of module
// nodes connected by typed ports. The graph persists as plain JSON so users
// can share, version, and reload workflows.
//
// Design references:
//   • React Flow v12 Node/Edge shape (xyflow/xyflow)
//   • Activepieces "Piece props schema → auto form" pattern
//   • Rete.js Socket type system (we mirror it as PortType)
//   • n8n node I/O model (input items[] → output items[])

/** Port types — drive connection validation and visual coding.
 *  Narrow types (image, pdf, video…) flow into wider ones (file, files[])
 *  via an `assignableTo` table in portCompatibility.ts. */
export type PortType =
  | 'image'
  | 'images[]'
  | 'pdf'
  | 'pdfs[]'
  | 'gif'
  | 'video'
  | 'audio'
  | 'subtitle'
  | 'file'
  | 'files[]'
  | 'string'
  | 'number';

export type PortDirection = 'input' | 'output';

export interface PortDef {
  /** Handle id on the React Flow node — must be unique within the node. */
  id: string;
  /** Human-readable label shown beside the Handle. */
  label: string;
  type: PortType;
  /** Whether multiple incoming edges can merge into this input. */
  multiple?: boolean;
  /** If true, the port is required for the node to run. */
  required?: boolean;
}

/** Parameter schema — a minimal subset of JSON Schema we generate form
 *  controls from. Borrowed from Windmill / Activepieces' approach. */
export type ParamType = 'string' | 'number' | 'boolean' | 'select' | 'path';

export interface ParamDef {
  id: string;
  label: string;
  type: ParamType;
  /** For `select` — the dropdown options. */
  options?: { label: string; value: string }[];
  /** Default value when the node is first dropped. */
  default?: unknown;
  /** Min/max for `number` inputs. */
  min?: number;
  max?: number;
  /** Step for `number` inputs. */
  step?: number;
  /** Hint text shown below the input. */
  hint?: string;
  /** When true, the value must be set for the node to run. */
  required?: boolean;
}

export type NodeCategory =
  | 'io'
  | 'image'
  | 'pdf'
  | 'gif'
  | 'video'
  | 'audio'
  | 'subtitle';

/** Static definition of a workflow module — registered once, referenced by
 *  every node instance of that type. The `execute` function is the contract
 *  between the visual graph and the Rust backend. */
export interface ModuleDef {
  type: string;
  name: string;
  category: NodeCategory;
  description?: string;
  inputs: PortDef[];
  outputs: PortDef[];
  params: ParamDef[];
  /**
   * Execute the node against concrete inputs and params. Returns a map of
   * output port id → value, where values are typically file paths.
   *
   * Implementations should:
   *   • Call into Rust via `invoke()` (useConversion dispatches by method)
   *   • Emit progress via the ExecContext callback
   *   • Throw on hard failure (the engine catches and halts the run)
   */
  execute: (ctx: ExecContext) => Promise<Record<string, unknown>>;
}

/** Runtime context passed to ModuleDef.execute. */
export interface ExecContext {
  /** Resolved input values keyed by input port id. For `multiple` inputs the
   *  value is an array; otherwise it's a single value. */
  inputs: Record<string, unknown | unknown[]>;
  /** User-set parameter values keyed by param id. */
  params: Record<string, unknown>;
  /** Report progress (0..1) and a free-form message. */
  onProgress: (ratio: number, message?: string) => void;
  /** Node id — useful for logging. */
  nodeId: string;
}

/** Per-node runtime state stored on the React Flow Node's `data` field. */
export interface ModuleNodeData extends Record<string, unknown> {
  /** Module type — references a ModuleDef in the registry. */
  moduleType: string;
  /** User-set parameter values. */
  params: Record<string, unknown>;
  /** Runtime state — updated by the engine during execution. */
  status: 'idle' | 'running' | 'success' | 'error';
  /** 0..1 progress, only meaningful when status === 'running'. */
  progress: number;
  /** Last status message (error detail / progress text). */
  message?: string;
  /** Resolved output values after a successful run — keyed by output port id.
   *  Used by downstream nodes to read upstream results. */
  outputs?: Record<string, unknown>;
  /** Free-form label the user can edit. Falls back to the module name. */
  label?: string;
}

export type ModuleNode = Node<ModuleNodeData, 'module'>;
export type ModuleEdge = Edge;

/** Top-level persisted workflow document. */
export interface WorkflowDoc {
  version: 1;
  name: string;
  nodes: ModuleNode[];
  edges: ModuleEdge[];
  createdAt: number;
  updatedAt: number;
}
