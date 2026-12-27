import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import MiniPlayerBar from '../player/MiniPlayerBar';
import { initAudioBridge } from '../player/audioElement';
import { useAlbumThemeTint } from '../player/theme/useAlbumThemeTint';
import CommandPalette from '../command-palette/CommandPalette';
import { useCommandPaletteHotkey } from '../command-palette/useCommandPaletteHotkey';
import { SettingsModal, useSettings } from '../settings';
import { ErrorBoundary, Toast } from '../components/ui';
import { ClipboardHistoryPopup, useClipboardHistoryHotkey } from '../system';
import MediaPreviewHost from '../modules/_shared/MediaPreview';
import { useDeepLinkRouting, useGlassEffectLevel } from './useGlobalBoot';
import { isTauriRuntime } from '../lib/dialog';

// The immersive player panel pulls in the visualizer stack (three.js), so it
// is lazy-loaded — the shell itself should not pay ~1.2 MB for a panel that
// may never be opened.
const PlayerPanel = lazy(() => import('../player/PlayerPanel'));

// src/shell/AppShell.tsx
// Frameless Tauri window shell. The unified 48px top bar lives inside
// MainLayout (so it spans the full content width including above the sidebar);
// AppShell only owns the children slot + the always-mounted global overlays:
//   • ErrorBoundary — catches render-time exceptions in any route/module so
//     a broken converter never takes down the whole app.
//   • Toast — global notification stack (top-right, spring entrance, drag to dismiss).
//   • ClipboardHistoryPopup — Ctrl/Cmd+Shift+V popup backed by Rust watcher.
//   • MiniPlayerBar (bottom-docked, collapses to 0 height when empty)
//   • PlayerPanel (slide-up immersive stage)
//   • CommandPalette (Cmd/Ctrl+K + Alt+Space global shortcut)
//   • SettingsModal
//
// Boot hooks (registered once at this level so they work regardless of route):
//   • useDeepLinkRouting — parses `#paperkit/module/<id>?prompt=...` intents
//     from the URL so external links / future Tauri deep-link events can
//     route the user straight into a module + carry a prompt.
//   • useGlassEffectLevel — probes backdrop-filter support + reduced-
//     transparency preference and stamps `data-glass-level` on `<html>`
//     so CSS degrades glass surfaces gracefully on unsupported platforms.
//   • useCommandPaletteHotkey / useClipboardHistoryHotkey — global hotkeys.
//   • useAlbumThemeTint — injects album-art color into `--glass-tint`.

interface AppShellProps {
  children: ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
  // Wire the global Audio element to the usePlayer store once on mount.
  // initAudioBridge() is idempotent — safe under React.StrictMode.
  useEffect(() => {
    initAudioBridge();
  }, []);

  // Register the global Ctrl/Cmd+K hotkey for the command palette.
  useCommandPaletteHotkey();

  // Register the global Ctrl/Cmd+Shift+V hotkey for clipboard history.
  useClipboardHistoryHotkey();

  // Inject the album-art primary color as the --glass-tint CSS variable so
  // every .glass surface in the app subtly shifts hue with the playing
  // track. Cleared automatically when playback stops or the user prefers
  // reduced transparency.
  useAlbumThemeTint();

  // Parse `nexus://` deep-link intents from the URL hash / query string
  // and route them to the matching module. Future Tauri deep-link events
  // will feed into the same parse path so the front end is ready.
  useDeepLinkRouting();

  // Probe backdrop-filter / reduced-transparency and stamp
  // `data-glass-level` on `<html>` so .glass / .glass-strong degrade
  // gracefully on platforms without native vibrancy.
  useGlassEffectLevel();

  // Load persisted settings once on boot (no-op when the Tauri store is
  // unavailable, e.g. running in a plain browser sandbox).
  useEffect(() => {
    void useSettings.getState().loadFromStore();
  }, []);

  // Push the configured ffmpeg path to the Rust side so every module
  // (audio/video conversion, GIF, thumbnails) actually honors the setting.
  const ffmpegPath = useSettings((s) => s.ffmpegPath);
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invoke('set_ffmpeg_path', { path: ffmpegPath }).catch(() => undefined);
  }, [ffmpegPath]);

  // UI scale — the Appearance font-size slider (12–18) used to persist a
  // value that never reached the DOM. Scaling the shell root makes it real
  // without touching every module's hard-coded px sizes.
  const fontSize = useSettings((s) => s.fontSize);

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--color-bg)',
        color: 'var(--color-text)',
        fontFamily: 'var(--font-sans)',
        zoom: fontSize / 14,
      }}
    >
      {/* ===== Main content (MainLayout renders the unified TopBar here) ===== */}
      <ErrorBoundary label="Paperkit Shell">
        <div className="relative flex min-h-0 flex-1 flex-col">
          {children}
        </div>
      </ErrorBoundary>

      {/* ===== MiniPlayerBar (always mounted; collapses to 0 height when empty) ===== */}
      <MiniPlayerBar />

      {/* ===== PlayerPanel overlay (lazy; gated by usePlayer.isPanelOpen) ===== */}
      <Suspense fallback={null}>
        <PlayerPanel />
      </Suspense>

      {/* ===== Global overlays ===== */}
      <CommandPalette />
      <SettingsModal />
      <ClipboardHistoryPopup />
      <MediaPreviewHost />
      <Toast />
    </div>
  );
}
