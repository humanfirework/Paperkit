import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Slider } from '../components/ui';
import { useTheme, type ThemeMode } from '../theme/useTheme';
import { useSettings } from './useSettings';

// src/settings/AppearanceSettingsSubview.tsx
// Theme mode + accent presets + custom color picker + font size slider.

const ACCENT_PRESETS = [
  '#3b6fe0', // blue (default)
  '#3e8e7e', // sage
  '#5e6bc0', // indigo
  '#b07c3e', // amber
  '#b06a6a', // rose
  '#64707e', // slate
];

const cardClass = 'rounded-[var(--radius-lg)] border p-4';
const cardStyle = {
  borderColor: 'var(--color-border-subtle)',
  backgroundColor: 'var(--color-surface)',
} as const;

const MODES: { value: ThemeMode; labelKey: 'settings.themeLight' | 'settings.themeDark'; icon: typeof Sun }[] = [
  { value: 'light', labelKey: 'settings.themeLight', icon: Sun },
  { value: 'dark', labelKey: 'settings.themeDark', icon: Moon },
];

export default function AppearanceSettingsSubview() {
  const { t } = useTranslation();
  const mode = useTheme((s) => s.mode);
  const setMode = useTheme((s) => s.setMode);
  const accent = useTheme((s) => s.accent);
  const setAccent = useTheme((s) => s.setAccent);
  const fontSize = useSettings((s) => s.fontSize);
  const setFontSize = useSettings((s) => s.setFontSize);

  return (
    <div className="space-y-6">
      {/* ----- Theme mode ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Monitor size={14} /> {t('settings.theme')}
        </h3>
        <div className={`${cardClass} space-y-3`} style={cardStyle}>
          <div className="flex gap-3">
            {MODES.map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMode(opt.value)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[13px] transition-colors"
                  style={{
                    borderColor: active
                      ? 'var(--color-accent)'
                      : 'var(--color-border)',
                    backgroundColor: active
                      ? 'var(--color-accent-soft)'
                      : 'transparent',
                    color: 'var(--color-text)',
                  }}
                >
                  <Icon size={14} />
                  {t(opt.labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ----- Accent ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Palette size={14} /> {t('settings.accentColor')}
        </h3>
        <div className={`${cardClass} space-y-3`} style={cardStyle}>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map((c) => {
              const active = accent.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccent(c)}
                  aria-label={`accent ${c}`}
                  className="h-7 w-7 rounded-full border-2 transition-transform hover:scale-110"
                  style={{
                    backgroundColor: c,
                    borderColor: active
                      ? 'var(--color-text)'
                      : 'transparent',
                    boxShadow: active ? `0 0 0 2px ${c}` : 'none',
                  }}
                />
              );
            })}
            <label
              className="relative flex h-7 w-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2"
              style={{ borderColor: 'var(--color-border)' }}
              title={t('common.customColor')}
            >
              <Palette size={12} style={{ color: 'var(--color-text-muted)' }} />
              <input
                type="color"
                value={accent}
                onChange={(e) => setAccent(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
          </div>
          <div
            className="text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            {t('settings.current', { value: accent })}
          </div>
        </div>
      </section>

      {/* ----- Font size ----- */}
      <section>
        <h3
          className="mb-3 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {t('settings.fontSize')}
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          <Slider
            value={fontSize}
            min={12}
            max={18}
            step={1}
            onChange={setFontSize}
            label={`${t('settings.fontSize')} · 12 - 18`}
            format={(v) => `${v}px`}
          />
        </div>
      </section>
    </div>
  );
}
