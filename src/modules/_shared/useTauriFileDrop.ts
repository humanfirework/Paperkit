import { useEffect } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

// src/modules/_shared/useTauriFileDrop.ts
// Tauri 2 production drag/drop listener. With `dragDropEnabled` enabled (the
// Tauri default) the webview suppresses HTML5 drag/drop and emits native drop
// events instead:
//   • Tauri 2: `tauri://drag-drop` with payload `{ paths: string[], position }`
//   • Legacy  : `tauri://file-drop` with payload `string[]`
// We listen to both and deduplicate bursts so a single drop never adds twice.
// In a plain browser session neither event fires and HTML5 `useFileDrop` runs.

interface UseTauriFileDropOptions {
  onPaths: (paths: string[]) => void;
}

interface TauriDragDropEvent {
  paths?: string[];
}

const extractPaths = (payload: unknown): string[] => {
  if (Array.isArray(payload)) {
    return payload.filter((p): p is string => typeof p === 'string');
  }
  if (payload && typeof payload === 'object' && 'paths' in payload) {
    const paths = (payload as TauriDragDropEvent).paths;
    if (Array.isArray(paths)) {
      return paths.filter((p): p is string => typeof p === 'string');
    }
  }
  return [];
};

export const useTauriFileDrop = ({ onPaths }: UseTauriFileDropOptions) => {
  useEffect(() => {
    let cancelled = false;
    const unlisteners: UnlistenFn[] = [];
    let lastSignature = '';
    let lastTime = 0;

    const dispatch = (payload: unknown) => {
      const paths = extractPaths(payload);
      if (paths.length === 0) return;
      const signature = paths.join('\u0000');
      const now = Date.now();
      if (signature === lastSignature && now - lastTime < 300) return;
      lastSignature = signature;
      lastTime = now;
      onPaths(paths);
    };

    const setup = async () => {
      try {
        const fns = await Promise.all([
          listen<unknown>('tauri://drag-drop', (event) => dispatch(event.payload)),
          listen<unknown>('tauri://file-drop', (event) => dispatch(event.payload)),
        ]);
        if (cancelled) {
          fns.forEach((fn) => fn());
        } else {
          unlisteners.push(...fns);
        }
      } catch {
        // Outside Tauri (browser dev) — silent no-op.
      }
    };

    void setup();

    return () => {
      cancelled = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [onPaths]);
};

/** Derive a basename from an absolute or relative path. */
export const basename = (path: string): string => {
  const idx = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return idx >= 0 ? path.slice(idx + 1) : path;
};

/** Strip the extension from a filename. */
export const withoutExt = (name: string): string => {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
};
