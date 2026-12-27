// src/modules/_shared/outputDir.ts
// Shared output-directory helpers used by every converter module.
//
// Design goals (see the "输出与批量处理" section in README):
//   1. Remember the last directory the user explicitly picked *per module*, so
//      coming back to the same tool doesn't force re-selecting a folder.
//   2. Fall back to the global default output directory from Settings when
//      the module has no remembered choice yet.
//   3. Finally fall back to the source file's own directory when the user
//      leaves the picker empty — "留空 = 同源目录" works consistently across
//      every module instead of disabling the start button.
//
// The hook is intentionally tiny (useState + localStorage) so it stays
// compatible with the browser preview and the Vitest jsdom environment.

import { useCallback, useState } from 'react';
import { useSettings } from '../../settings/useSettings';

/** Directory part of an absolute path (`C:\a\b.png` → `C:\a`, `/a/b.png` → `/a`). */
export const dirOf = (p: string): string => {
  if (!p) return '';
  return p.replace(/[/\\][^/\\]+$/, '');
};

/** Join a directory and a child name using the separator style of `dir`. */
export const joinPath = (dir: string, name: string): string => {
  if (!dir) return name;
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return `${dir.replace(/[/\\]+$/, '')}${sep}${name}`;
};

export const OUTPUT_DIR_STORAGE_PREFIX = 'paperkit:output-dir:';
export const INPUT_DIR_STORAGE_PREFIX = 'paperkit:input-dir:';

/** Last directory the user opened for input files in `moduleId`, or ''. */
export const readLastInputDir = (moduleId: string): string => {
  try {
    return localStorage.getItem(INPUT_DIR_STORAGE_PREFIX + moduleId) ?? '';
  } catch {
    return '';
  }
};

/** Remember an explicitly picked input directory for `moduleId`. */
export const rememberInputFolder = (moduleId: string, dir: string): void => {
  try {
    if (dir) {
      localStorage.setItem(INPUT_DIR_STORAGE_PREFIX + moduleId, dir);
    } else {
      localStorage.removeItem(INPUT_DIR_STORAGE_PREFIX + moduleId);
    }
  } catch {
    // Best effort.
  }
};

/**
 * Remember the directory of a just-picked input file, so the next
 * "选择文件" dialog opens where the user last found their files.
 */
export const rememberInputPath = (moduleId: string, filePath: string): void => {
  const dir = dirOf(filePath);
  if (dir && dir !== filePath) rememberInputFolder(moduleId, dir);
};

/** Last directory explicitly picked for `moduleId`, or '' when unset. */
export const readLastOutputDir = (moduleId: string): string => {
  try {
    return localStorage.getItem(OUTPUT_DIR_STORAGE_PREFIX + moduleId) ?? '';
  } catch {
    return '';
  }
};

/** Persist (or clear when empty) the last picked directory for `moduleId`. */
export const rememberOutputDir = (moduleId: string, dir: string): void => {
  try {
    if (dir) {
      localStorage.setItem(OUTPUT_DIR_STORAGE_PREFIX + moduleId, dir);
    } else {
      localStorage.removeItem(OUTPUT_DIR_STORAGE_PREFIX + moduleId);
    }
  } catch {
    // Storage may be unavailable (private mode / SSR) — remember-as-best-effort.
  }
};

/**
 * Per-module output directory state with persistence.
 *
 * Priority on first mount:
 *   remembered per-module directory → Settings.defaultOutputDir → ''
 */
export const useOutputDir = (
  moduleId: string,
): [string, (dir: string) => void] => {
  const [outputDir, setOutputDirState] = useState<string>(
    () => readLastOutputDir(moduleId) || useSettings.getState().defaultOutputDir,
  );

  const setOutputDir = useCallback(
    (dir: string) => {
      setOutputDirState(dir);
      rememberOutputDir(moduleId, dir);
    },
    [moduleId],
  );

  return [outputDir, setOutputDir];
};

/**
 * Resolve the effective output directory for a batch run.
 *
 * Explicit pick wins; otherwise use the directory of the first queued file
 * that has a path. Returns '' only when neither is available.
 */
export const resolveOutputDir = (
  outputDir: string | undefined | null,
  files: Array<{ path?: string } | string | null | undefined>,
): string => {
  if (outputDir && outputDir.trim()) return outputDir.trim();
  for (const f of files) {
    const p = typeof f === 'string' ? f : (f?.path ?? '');
    if (!p) continue;
    const d = dirOf(p);
    if (d) return d;
  }
  return '';
};