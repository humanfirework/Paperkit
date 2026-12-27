import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Info,
  Palette,
  Settings as SettingsIcon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSettings, type SettingsTab } from './useSettings';
import GeneralSettingsSubview from './GeneralSettingsSubview';
import AppearanceSettingsSubview from './AppearanceSettingsSubview';
import ConversionSettingsSubview from './ConversionSettingsSubview';
import PathsSettingsSubview from './PathsSettingsSubview';
import AboutSettingsSubview from './AboutSettingsSubview';

// src/settings/SettingsModal.tsx
// Modal container with a left 200px tab rail and right content area.
// AnimatePresence controls open/close; the card uses a spring scale-in.

const TABS: { id: SettingsTab; labelKey: string; icon: typeof SettingsIcon }[] = [
  { id: 'general', labelKey: 'settings.general', icon: SettingsIcon },
  { id: 'appearance', labelKey: 'settings.appearance', icon: Palette },
  { id: 'conversion', labelKey: 'settings.conversion', icon: SlidersHorizontal },
  { id: 'paths', labelKey: 'settings.paths', icon: SettingsIcon },
  { id: 'about', labelKey: 'settings.about', icon: Info },
];

const TAB_LABEL_KEY: Record<SettingsTab, string> = {
  general: 'settings.general',
  appearance: 'settings.appearance',
  conversion: 'settings.conversion',
  paths: 'settings.paths',
  about: 'settings.about',
};

export default function SettingsModal() {
  const isOpen = useSettings((s) => s.isOpen);
  const activeTab = useSettings((s) => s.activeTab);
  const setTab = useSettings((s) => s.setTab);
  const close = useSettings((s) => s.close);
  const { t } = useTranslation();

  // Escape closes (the palette also has its own Escape handler, but the
  // settings modal is a separate overlay).
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, close]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[9100] flex items-center justify-center px-4"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.32)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={close}
        >
          <motion.div
            className="flex h-[560px] max-h-[80vh] w-full max-w-[760px] overflow-hidden rounded-[var(--radius-xl)] border shadow-[var(--shadow-xl)]"
            style={{
              borderColor: 'var(--color-border-strong)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
            }}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* ===== Left tab rail ===== */}
            <nav
              className="flex w-[160px] shrink-0 flex-col border-r"
              style={{
                borderColor: 'var(--color-border-subtle)',
                backgroundColor: 'var(--color-surface-sunken)',
              }}
            >
              <div
                className="flex h-[52px] shrink-0 items-center px-4 text-[13px] font-semibold"
                style={{ color: 'var(--color-text)' }}
              >
                {t('settings.title')}
              </div>
              <ul className="flex flex-1 flex-col gap-0.5 p-2">
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <li key={tab.id}>
                      <button
                        type="button"
                        onClick={() => setTab(tab.id)}
                        className="flex w-full items-center gap-2 rounded-[var(--radius-md)] px-2 py-1.5 text-left text-[13px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
                        style={{
                          color: active
                            ? 'var(--color-text)'
                            : 'var(--color-text-muted)',
                          backgroundColor: active
                            ? 'var(--color-active)'
                            : 'transparent',
                          fontWeight: active ? 500 : 400,
                        }}
                      >
                        <Icon
                          size={15}
                          style={{
                            color: active
                              ? 'var(--color-accent)'
                              : 'currentColor',
                          }}
                        />
                        <span>{t(tab.labelKey)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* ===== Right content area ===== */}
            <div className="flex min-w-0 flex-1 flex-col">
              <header
                className="flex h-[52px] shrink-0 items-center justify-between border-b px-5"
                style={{ borderColor: 'var(--color-border-subtle)' }}
              >
                <span
                  className="text-[14px] font-semibold"
                  style={{ color: 'var(--color-text)' }}
                >
                  {t(TAB_LABEL_KEY[activeTab])}
                </span>
                <button
                  type="button"
                  onClick={close}
                  aria-label={t('common.close')}
                  className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-surface-2)]"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X size={16} />
                </button>
              </header>

              <div
                className="flex-1 overflow-y-auto p-6"
                style={{ backgroundColor: 'var(--color-bg)' }}
              >
                {activeTab === 'general' && <GeneralSettingsSubview />}
                {activeTab === 'appearance' && <AppearanceSettingsSubview />}
                {activeTab === 'conversion' && <ConversionSettingsSubview />}
                {activeTab === 'paths' && <PathsSettingsSubview />}
                {activeTab === 'about' && <AboutSettingsSubview />}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
