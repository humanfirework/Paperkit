import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import AppShell from './shell/AppShell';
import SplashScreen from './shell/SplashScreen';
import MainLayout from './shell/MainLayout';
import Home from './pages/Home';
import { REGISTRY } from './registry/registry';
import type { ConverterModule, ModuleCategory } from './registry/definition';
import { useNavigation } from './store/useNavigation';
import { useModulePrefs } from './store/useModulePrefs';
import { initTheme } from './theme/useTheme';
import { useDragOverlay } from './hooks/useDragOverlay';

// src/App.tsx
// Stage 1 + 2 wiring: splash boot → AppShell → MainLayout → registry-driven
// module rendering.
//
// Stage 4 cleanup: the command palette + settings modal are now mounted
// inside AppShell as global overlays, so this file no longer owns a
// commandPaletteOpen state, a Cmd+K hotkey effect, or a settings route
// placeholder. App.tsx is back to just boot/splash + routing.
//
// Task 5.2: mounts the global Toast container + a window-level drag overlay
// so file-drops anywhere show a full-screen accent hint.

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  const activeModuleId = useNavigation((s) => s.activeModuleId);
  const setActiveModule = useNavigation((s) => s.setActiveModule);

  // Global file-drag overlay. Renders a full-screen hint while the user
  // drags files over the window. No-op until files enter.
  const dragOverlay = useDragOverlay();

  // Apply persisted theme once on boot. Subsequent toggles flow through the
  // useTheme actions which update <html> attributes directly — no re-render
  // needed at the App level since all components read CSS variables.
  useEffect(() => {
    initTheme();
  }, []);

  const activeModule = activeModuleId
    ? REGISTRY.byId[activeModuleId] ?? null
    : null;

  // Modules disabled from the Plugin Center are hidden from the sidebar,
  // home grid and command palette. The registry keeps them so re-enabling
  // is instant.
  const disabledModules = useModulePrefs((s) => s.disabled);
  const modulesByCategory = useMemo(() => {
    if (disabledModules.length === 0) return REGISTRY.byCategory;
    const out = {} as Record<ModuleCategory, ConverterModule[]>;
    for (const [cat, mods] of Object.entries(REGISTRY.byCategory)) {
      out[cat as ModuleCategory] = mods.filter(
        (m) => !disabledModules.includes(m.id),
      );
    }
    return out;
  }, [disabledModules]);

  // If the user disables the module currently on screen, return Home.
  useEffect(() => {
    if (activeModuleId && disabledModules.includes(activeModuleId)) {
      setActiveModule(null);
    }
  }, [activeModuleId, disabledModules, setActiveModule]);

  const handleSelectModule = (id: string) => {
    setActiveModule(id);
  };

  return (
    <>
      <AppShell>
        <MainLayout
          modulesByCategory={modulesByCategory}
          activeModule={activeModule}
          activeModuleId={activeModuleId}
          homeContent={
            <Home
              modulesByCategory={modulesByCategory}
              onSelectModule={handleSelectModule}
            />
          }
          onSelectModule={handleSelectModule}
        />
      </AppShell>

      {/* Task 5.2: global drag overlay (Toast is mounted once inside AppShell) */}
      {dragOverlay}

      <AnimatePresence>
        {showSplash && (
          <SplashScreen onComplete={() => setShowSplash(false)} />
        )}
      </AnimatePresence>
    </>
  );
}
