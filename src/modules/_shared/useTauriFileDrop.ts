import { useEffect } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

// src/modules/_shared/useTauriFileDrop.ts
// Tauri 2 production drag/drop listener. When `dragDropEnabled` is left at its
// default (true) the webview suppresses HTML5 drag/drop events and emits
// `tauri://file-drop` instead — this hook picks up those paths. In a plain
// browser dev session the event never fires, so the hook is a silent no-op
// and the HTML5-based `useFileDrop` takes over.

interface UseTauriFileDropOptions {
  onPaths: (paths: string[]) => void;
}

export const useTauriFileDrop = ({ onPaths }: UseTauriFileDropOptions) => {
  useEffect(() => {
    let cancelled = false;
    let unlisten: UnlistenFn | null = null;

    const setup = async () => {
      try {
        unlisten = await listen<string[]>('tauri://file-drop', (event) => {
          const paths = event.payload;
          if (Array.isArray(paths) && paths.length > 0) {
            onPaths(paths);
          }
        });
        if (cancelled) unlisten();
      } catch {
        // Outside Tauri (browser dev) — silent no-op.
      }
    };

    void setup();

    return () => {
      cancelled = true;
      unlisten?.();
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
