import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Minus, Square, X, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/shell/WindowControls.tsx
// macOS-style three-button cluster. Calls Tauri 2's Window API directly.
// The Rust backend also exposes `window_minimize/maximize/close/toggle_maximize`
// commands, but the high-level API is preferred when available.
//
// Environment guard: in a plain browser (no Tauri runtime), `getCurrentWindow()`
// throws because `__TAURI_INTERNALS__` is missing. We probe for that internals
// marker and short-circuit to `null` so the component can be mounted safely in
// dev previews, Storybook, or screenshots without crashing the whole tree
// (which previously got caught by the app-level ErrorBoundary and rendered a
// "Something went wrong" page for every route).

const isTauriRuntime =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const baseBtn =
  'flex h-full w-[46px] items-center justify-center transition-colors duration-150';

export default function WindowControls() {
  const { t } = useTranslation();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime) return;
    const appWindow = getCurrentWindow();
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    const sync = async () => {
      try {
        const maximized = await appWindow.isMaximized();
        if (!cancelled) setIsMaximized(maximized);
      } catch {
        if (!cancelled) setIsMaximized(false);
      }
    };

    void sync();
    appWindow
      .onResized(() => {
        void sync();
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {
        /* listener registration can fail if the window handle goes away */
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  if (!isTauriRuntime) return null;

  const onMinimize = () => {
    void getCurrentWindow().minimize();
  };
  const onToggleMaximize = async () => {
    await getCurrentWindow().toggleMaximize();
    try {
      setIsMaximized(await getCurrentWindow().isMaximized());
    } catch {
      /* ignore */
    }
  };
  const onClose = () => {
    void getCurrentWindow().close();
  };

  return (
    <div className="flex h-full items-stretch">
      <button
        type="button"
        aria-label={t('common.minimize')}
        title={t('common.minimize')}
        onClick={onMinimize}
        className={`${baseBtn} text-[var(--color-text-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text)]`}
      >
        <Minus size={16} />
      </button>
      <button
        type="button"
        aria-label={isMaximized ? t('common.restore') : t('common.maximize')}
        title={isMaximized ? t('common.restore') : t('common.maximize')}
        onClick={onToggleMaximize}
        className={`${baseBtn} text-[var(--color-text-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-text)]`}
      >
        {isMaximized ? <Copy size={13} /> : <Square size={13} />}
      </button>
      <button
        type="button"
        aria-label={t('common.close')}
        title={t('common.close')}
        onClick={onClose}
        className={`${baseBtn} text-[var(--color-text-muted)] hover:bg-[#e81123] hover:text-white`}
      >
        <X size={16} />
      </button>
    </div>
  );
}
