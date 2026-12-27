import { useEffect } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { useCommandPalette } from './useCommandPalette';

// src/command-palette/useCommandPaletteHotkey.ts
// Registers the in-app keyboard shortcuts for the command palette and the
// Tauri-side global-summon event listener. Mount once at the App root.
//
// Two summon paths:
//   • Ctrl/Cmd+K — in-app hotkey (always works, even in a plain browser)
//   • nexus://summon — emitted by `system::toggle_main_window_near_cursor`
//     in Rust after Alt+Space (Win/Linux) / Super+Space (macOS) shows the
//     main window. Auto-opens the palette so the user can type immediately,
//     matching the uTools/Raycast "appear + cursor already in search box" UX.
//
// The global Alt+Space hotkey itself is registered on the Rust side
// (`system::setup_global_shortcut`) — not here — because it must fire even
// when the window is hidden / unfocused.

/** True when the Tauri runtime is available (i.e. running inside the app). */
const isTauriAvailable = (): boolean => {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ ??
      (window as unknown as { __TAURI__?: unknown }).__TAURI__,
  );
};

export const useCommandPaletteHotkey = (): void => {
  const toggle = useCommandPalette((s) => s.toggle);
  const close = useCommandPalette((s) => s.close);
  const open = useCommandPalette((s) => s.open);

  // In-app keydown: Ctrl/Cmd+K toggles, Escape closes.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggle();
        return;
      }
      if (e.key === 'Escape') {
        // Close on Escape — the palette UI also handles this locally, but
        // this covers the case where focus has drifted outside the input.
        if (useCommandPalette.getState().isOpen) {
          e.preventDefault();
          close();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [toggle, close]);

  // Tauri global-summon listener: Alt+Space / Super+Space → open palette.
  // Skipped in browser sandbox so dev mode stays usable. Both the current and
  // legacy event names are accepted during the rename window.
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let unlisteners: UnlistenFn[] = [];
    let cancelled = false;
    Promise.all(
      ['paperkit://summon', 'nexus://summon'].map((event) =>
        listen(event, () => open()),
      ),
    ).then((fns) => {
      if (cancelled) {
        fns.forEach((fn) => fn());
      } else {
        unlisteners = fns;
      }
    });
    return () => {
      cancelled = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [open]);
};
