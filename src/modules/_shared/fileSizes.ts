// src/modules/_shared/fileSizes.ts
// Fill in real byte sizes for FileItems that were added by path only
// (dialog picks, folder scans, drag-and-drop). Without this the list shows
// "0 B" for every path-based item — which looked like the file was empty.

import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '../../lib/dialog';
import type { FileItem } from './types';

/** Return byte sizes for `paths` (0 for missing files / non-Tauri runtime). */
export async function statFileSizes(paths: string[]): Promise<number[]> {
  if (paths.length === 0) return [];
  if (!isTauriRuntime()) return paths.map(() => 0);
  try {
    return await invoke<number[]>('stat_file_sizes', { paths });
  } catch {
    return paths.map(() => 0);
  }
}

/**
 * Return a copy of `items` with `size` filled in for any item that has a path
 * but size 0. Non-Tauri runtimes simply get the original items back.
 */
export async function withFileSizes(items: FileItem[]): Promise<FileItem[]> {
  const missing = items.filter((f) => f.path && f.size === 0);
  if (missing.length === 0) return items;
  const sizes = await statFileSizes(missing.map((f) => f.path));
  const byId = new Map<string, number>();
  missing.forEach((f, i) => byId.set(f.id, sizes[i] ?? 0));
  return items.map((f) => {
    const size = byId.get(f.id);
    return size && size > 0 && f.size === 0 ? { ...f, size } : f;
  });
}

/**
 * Fill sizes for items that were just appended to a state list. `merge`
 * receives an updater that patches matching ids in place without reordering
 * or resurrecting removed items.
 */
export async function hydrateSizesInto(
  items: FileItem[],
  patch: (updater: (prev: FileItem[]) => FileItem[]) => void,
): Promise<void> {
  const filled = await withFileSizes(items);
  const sizeById = new Map<string, number>();
  for (const f of filled) {
    if (f.size > 0) sizeById.set(f.id, f.size);
  }
  if (sizeById.size === 0) return;
  patch((prev) =>
    prev.map((f) => {
      const s = sizeById.get(f.id);
      return s && f.size === 0 ? { ...f, size: s } : f;
    }),
  );
}