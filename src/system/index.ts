// src/system/index.ts
// System-integration surface (launcher-style). Mounts the global overlays
// that mirror Tauri system commands: clipboard history popup, quick-search
// window bridge, etc.

export { default as ClipboardHistoryPopup } from './ClipboardHistoryPopup';
export { useClipboardHistoryHotkey } from './useClipboardHistoryHotkey';
export {
  useClipboardHistory,
  writeClipboard,
  type ClipboardEntry,
  type ClipboardHistoryState,
} from './clipboardHistory';
