import { motion } from 'framer-motion';
import { Moon, Search, Sparkles, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/useTheme';
import { useCommandPalette } from '../command-palette/useCommandPalette';
import BrandMark from './BrandMark';
import WindowControls from './WindowControls';

// src/shell/TopBar.tsx
// 44px frameless-window header spanning the full width (above the sidebar).
//
//   [mark Nexus] │ 首页 / 图片转换   [ 搜索 ⌘K ]   [AI] [☀/🌙] [─ ▢ ✕]
//
// The header is a Tauri drag region; buttons/inputs opt out through the
// global rule in src/index.css. The language toggle moved into
// Settings → 通用 → 界面语言 to keep the right side to three controls.

export interface TopBarProps {
  breadcrumb: string;
}

const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export default function TopBar({ breadcrumb }: TopBarProps) {
  const mode = useTheme((s) => s.mode);
  const toggleMode = useTheme((s) => s.toggleMode);
  const openPalette = useCommandPalette((s) => s.open);
  const setQuery = useCommandPalette((s) => s.setQuery);
  const { t } = useTranslation();

  const homeLabel = t('nav.home', '首页');
  const isHome = breadcrumb === homeLabel;

  const openAIPalette = () => {
    // Opens the launcher with a ">" prefix so the input is ready for a
    // natural-language query; matching intercepts the prefix later.
    openPalette();
    window.requestAnimationFrame(() => setQuery('> '));
  };

  const iconBtn =
    'flex h-[30px] w-[30px] items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150 hover:bg-[var(--color-hover)]';

  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center gap-2 border-b px-3"
      style={{
        borderColor: 'var(--color-border-subtle)',
        backgroundColor: 'color-mix(in srgb, var(--color-bg) 84%, transparent)',
        backdropFilter: 'blur(20px) saturate(140%)',
        WebkitBackdropFilter: 'blur(20px) saturate(140%)',
      }}
    >
      {/* ===== Brand ===== */}
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <BrandMark size={18} />
        <span
          className="text-[13px] font-semibold"
          style={{ color: 'var(--color-text)' }}
        >
          {t('app.name')}
        </span>
      </div>

      {/* ===== Breadcrumb ===== */}
      <div className="flex min-w-0 shrink items-center gap-1.5 pl-2 text-[12px]">
        <span
          className="h-4 w-px"
          style={{ backgroundColor: 'var(--color-border)' }}
          aria-hidden
        />
        <span style={{ color: 'var(--color-text-subtle)' }}>{homeLabel}</span>
        {!isHome && (
          <>
            <span style={{ color: 'var(--color-border-strong)' }}>/</span>
            <span
              className="truncate font-medium"
              style={{ color: 'var(--color-text)' }}
            >
              {breadcrumb}
            </span>
          </>
        )}
      </div>

      {/* ===== Center: command palette trigger ===== */}
      <div className="flex min-w-0 flex-1 justify-center px-4">
        <button
          type="button"
          onClick={openPalette}
          className="group flex h-[30px] w-full max-w-[420px] items-center gap-2 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-2)]"
          style={{
            color: 'var(--color-text-subtle)',
            backgroundColor: 'var(--color-surface-2)',
          }}
          title={t('commandPalette.placeholder')}
        >
          <Search size={14} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate text-left">
            {t('commandPalette.placeholder')}
          </span>
          <kbd
            className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
            style={{
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text-subtle)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {isMac ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
      </div>

      {/* ===== Right: AI / theme / window controls ===== */}
      <div className="flex shrink-0 items-center gap-0.5">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={openAIPalette}
          aria-label={t('topBar.aiAssistant')}
          title={t('topBar.aiAssistantHint')}
          className={iconBtn}
          style={{ color: 'var(--group-ai-fg)' }}
        >
          <Sparkles size={16} />
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={toggleMode}
          aria-label={
            mode === 'dark' ? t('settings.themeLight') : t('settings.themeDark')
          }
          title={
            mode === 'dark' ? t('settings.themeLight') : t('settings.themeDark')
          }
          className={iconBtn}
          style={{ color: 'var(--color-text-muted)' }}
        >
          {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </motion.button>

        <div className="ml-1 self-stretch" data-no-drag>
          <WindowControls />
        </div>
      </div>
    </header>
  );
}
