import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { ConverterModule, ModuleCategory } from '../registry/definition';
import Sidebar from './Sidebar';
import TopBar from './TopBar';

// src/shell/MainLayout.tsx
// Vertical shell: a 44px full-width TopBar on top, then the 240px Sidebar
// and the scrollable main content area.
//
// Navigation categories now live entirely in the Sidebar (SIDEBAR_FIXED +
// SUPER_GROUPS), so this component no longer owns an 8-item category list —
// the old list drifted out of sync with the 4-group information
// architecture.

interface MainLayoutProps {
  modulesByCategory: Record<ModuleCategory, ConverterModule[]>;
  activeModule: ConverterModule | null;
  homeContent: ReactNode;
  activeModuleId: string | null;
  onSelectModule: (id: string) => void;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export default function MainLayout({
  modulesByCategory,
  activeModule,
  homeContent,
  activeModuleId,
  onSelectModule,
}: MainLayoutProps) {
  const { t } = useTranslation();
  const breadcrumb = activeModule
    ? t(`modules.${activeModule.id}.title`, activeModule.title)
    : t('nav.home', '首页');

  const routeKey = activeModuleId ?? 'home';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar breadcrumb={breadcrumb} />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          modulesByCategory={modulesByCategory}
          activeModuleId={activeModuleId}
          onSelectModule={onSelectModule}
        />

        <main
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden"
          style={{ backgroundColor: 'var(--color-bg)' }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={routeKey}
              className="absolute inset-0 overflow-y-auto"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: EASE }}
            >
              {activeModule ? activeModule.render() : homeContent}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
