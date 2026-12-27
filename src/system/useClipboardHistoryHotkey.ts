import { useEffect } from 'react';
import { useClipboardHistory } from './clipboardHistory';

// src/system/useClipboardHistoryHotkey.ts
// Registers the global Ctrl/Cmd+Shift+V hotkey that toggles the
// ClipboardHistoryPopup. Mounted once at the AppShell level so the shortcut
// works regardless of the active route.
//
// We intentionally do NOT register this as a Tauri global shortcut (those
// fire even when the app is unfocused) — clipboard history only makes sense
// when Nexus is the active window. The in-app keydown listener is enough.

export const useClipboardHistoryHotkey = (): void => {
  const toggle = useClipboardHistory((s) => s.toggle);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Ctrl/Cmd + Shift + V
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'v'
      ) {
        e.preventDefault();
        void toggle();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [toggle]);
};
