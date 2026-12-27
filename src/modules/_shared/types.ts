// src/modules/_shared/types.ts
// Cross-module shared types. Kept framework-agnostic so individual converter
// modules can import without pulling React.

export type FileStatus = 'pending' | 'processing' | 'done' | 'error';

export interface FileItem {
  id: string;
  name: string;
  /** Absolute filesystem path (Tauri environment) or web path. */
  path: string;
  size: number;
  status: FileStatus;
  /** Source handle in browser previews, where only a File is available. */
  file?: File;
  /** Data URL or blob URL preview, optional. */
  thumbnail?: string;
  /** Error message when status === 'error'. */
  error?: string;
  /** Absolute path of the produced file once a conversion finishes (enables
   *  one-click preview of the result from the file row). */
  outputPath?: string;
  /** True when the row is part of a batch selection (managed by FileList). */
  selected?: boolean;
}

export type ConversionStatus = 'idle' | 'running' | 'done' | 'error';

export interface ProgressInfo {
  current: number;
  total: number;
  /** Currently processing file name, if known. */
  fileName?: string;
  /** Free-form status message from the sidecar. */
  message?: string;
  status: ConversionStatus;
}

export interface ConvertOptions {
  /** Sidecar method, e.g. "convert.image". */
  method: string;
  /** JSON-serialisable params passed to the sidecar. */
  params: Record<string, unknown>;
}

export interface ConversionResult {
  ok: boolean;
  result?: unknown;
  error?: string;
}
