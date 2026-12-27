import {
  open as tauriOpen,
  save as tauriSave,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from '@tauri-apps/plugin-dialog';
import { open as shellOpen } from '@tauri-apps/plugin-shell';
import i18n from '../i18n/config';
import { toast } from '../components/ui/Toast';

// src/lib/dialog.ts
// Thin wrapper around @tauri-apps/plugin-dialog.
//
// Every module used to import the plugin directly and swallow errors in a
// `catch {}`. In a browser preview the dialog never opens (no Tauri
// runtime), so pickers looked dead; inside Tauri a real failure (capability,
// sandbox denial) was equally invisible. Both now surface a toast.

export const isTauriRuntime = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const notifyDesktopOnly = () => {
  toast.info(i18n.t('dialog.desktopOnly'), 5200);
};

const notifyFailure = (err: unknown) => {
  const detail = err instanceof Error ? err.message : String(err);
  toast.error(i18n.t('dialog.failed', { error: detail }), 6000);
};

/** Open a file/folder picker. Returns the selected path(s) or null. */
export async function open(
  options?: OpenDialogOptions,
): Promise<string | string[] | null> {
  if (!isTauriRuntime()) {
    notifyDesktopOnly();
    return null;
  }
  try {
    return await tauriOpen(options);
  } catch (err) {
    notifyFailure(err);
    return null;
  }
}

/** Open a save dialog. Returns the chosen path or null. */
export async function save(
  options?: SaveDialogOptions,
): Promise<string | null> {
  if (!isTauriRuntime()) {
    notifyDesktopOnly();
    return null;
  }
  try {
    return await tauriSave(options);
  } catch (err) {
    notifyFailure(err);
    return null;
  }
}

/**
 * Reveal a file or directory in the OS file manager (Explorer / Finder /
 * xdg-open) via the shell plugin's `open`. No-op outside Tauri.
 */
export async function openPath(target: string): Promise<boolean> {
  if (!target) return false;
  if (!isTauriRuntime()) return false;
  try {
    await shellOpen(target);
    return true;
  } catch (err) {
    notifyFailure(err);
    return false;
  }
}
