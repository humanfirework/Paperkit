import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  ConversionResult,
  ConvertOptions,
  ProgressInfo,
} from './types';

// src/modules/_shared/useConversion.ts
// Task 0.8 — bridges React to the native Rust converters via Tauri commands.
// The former `invoke_sidecar` / `sidecar://progress` plumbing (Python sidecar)
// is gone. Each converter operation is now its own `#[tauri::command]` that
// calls into `converters::*` directly. Progress is reported on
// `convert://progress`.
//
// Consumer pages still call `run({ method, params })` with the legacy method
// names; an internal dispatcher maps each method to the corresponding Tauri
// command and reshapes the params to match the Rust function signatures.

interface ConvertProgressPayload {
  current: number;
  total: number;
  message?: string;
  id?: number;
}

const INITIAL: ProgressInfo = {
  current: 0,
  total: 0,
  status: 'idle',
};

export interface UseConversionResult {
  progress: ProgressInfo;
  isRunning: boolean;
  run: (options: ConvertOptions) => Promise<ConversionResult>;
  reset: () => void;
}

/**
 * Map a legacy sidecar `method` string to a native Tauri command + args.
 *
 * Tauri 2's command macro applies `#[serde(rename_all = "camelCase")]` to the
 * generated args struct, so top-level command parameters are passed in
 * camelCase from JS. Nested struct fields (inside `opts`) use serde defaults
 * (snake_case) because the Rust structs don't declare `rename_all`.
 */
function dispatch(
  method: string,
  params: Record<string, unknown>,
): { command: string; args: Record<string, unknown> } {
  switch (method) {
    case 'convert.ncm':
      return {
        command: 'convert_ncm',
        args: {
          inputs: [params.ncm_path],
          opts: {
            output_format: params.output_format ?? null,
            output_dir: params.output_dir,
          },
        },
      };

    case 'archive.create_zip':
    case 'archive.create_7z':
    case 'archive.create_tar': {
      const format =
        method === 'archive.create_zip'
          ? 'zip'
          : method === 'archive.create_7z'
            ? '7z'
            : 'tar';
      return {
        command: 'archive_compress',
        args: {
          inputs: params.files,
          output: params.output,
          opts: {
            format,
            password: params.password ?? null,
            level: null,
          },
        },
      };
    }

    case 'archive.extract':
      return {
        command: 'archive_extract',
        args: {
          archivePath: params.path,
          outputDir: params.output_dir,
          opts: { password: params.password ?? null },
        },
      };

    case 'pdf.merge':
      return {
        command: 'pdf_merge',
        args: { inputs: params.paths, output: params.output },
      };

    case 'pdf.split':
      return {
        command: 'pdf_split',
        args: { input: params.input, outputDir: params.output_dir },
      };

    case 'pdf.compress':
      return {
        command: 'pdf_compress',
        args: { input: params.input, output: params.output },
      };

    case 'pdf.images_to_pdf':
      return {
        command: 'pdf_images_to_pdf',
        args: { inputs: params.images, output: params.output },
      };

    case 'pdf.to_images':
      return {
        command: 'pdf_to_images',
        args: {
          input: params.input,
          outputDir: params.output_dir,
          dpi: 150,
        },
      };

    default:
      // Fallback: treat the method itself as a command name.
      return { command: method, args: params };
  }
}

export const useConversion = (): UseConversionResult => {
  const [progress, setProgress] = useState<ProgressInfo>(INITIAL);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unlisten: UnlistenFn | null = null;

    const setup = async () => {
      try {
        unlisten = await listen<ConvertProgressPayload>(
          'convert://progress',
          (event) => {
            if (cancelled) return;
            const { current, total, message } = event.payload;
            setProgress((prev) => ({
              current,
              total,
              message,
              fileName: prev.fileName,
              status: 'running',
            }));
          },
        );
        if (cancelled) unlisten();
      } catch {
        // Listening may fail outside Tauri (e.g. browser dev). Silent no-op.
      }
    };

    void setup();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const run = useCallback(
    async (options: ConvertOptions): Promise<ConversionResult> => {
      setIsRunning(true);
      setProgress({
        current: 0,
        total: 0,
        fileName: undefined,
        message: '准备中…',
        status: 'running',
      });
      try {
        const { command, args } = dispatch(options.method, options.params);
        const result = await invoke<unknown>(command, args);
        setProgress((prev) => ({
          ...prev,
          status: 'done',
          message: '完成',
        }));
        // `convert_ncm` returns Vec<NcmResult>; consumers read a single
        // result object, so unwrap the first element.
        const normalized =
          options.method === 'convert.ncm' &&
          Array.isArray(result) &&
          result.length > 0
            ? result[0]
            : result;
        return { ok: true, result: normalized };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        setProgress((prev) => ({
          ...prev,
          status: 'error',
          message,
        }));
        return { ok: false, error: message };
      } finally {
        setIsRunning(false);
      }
    },
    [],
  );

  const reset = useCallback(() => {
    setProgress(INITIAL);
    setIsRunning(false);
  }, []);

  return { progress, isRunning, run, reset };
};
