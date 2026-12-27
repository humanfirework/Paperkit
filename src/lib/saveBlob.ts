import { invoke } from '@tauri-apps/api/core';
import i18n from '../i18n/config';
import { toast } from '../components/ui/Toast';
import { isTauriRuntime, save as pickSave } from './dialog';

// src/lib/saveBlob.ts
// Persist a Blob produced in the webview (PDF→Word/Excel/ZIP exports).
//
// Desktop: ask for a path, then hand the bytes to `write_file_bytes` — this
// avoids the fs-plugin scope restrictions that would block writes outside
// the app data directory. Browser: normal download.

export async function saveBlob(
  blob: Blob,
  suggestedName: string,
): Promise<boolean> {
  if (!isTauriRuntime()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }

  const path = await pickSave({ defaultPath: suggestedName });
  if (!path) return false;

  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await invoke('write_file_bytes', { path, bytes: Array.from(bytes) });
    toast.success(i18n.t('common.saved', '已保存'));
    return true;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    toast.error(i18n.t('common.saveFailed', { error: detail }), 6000);
    return false;
  }
}
