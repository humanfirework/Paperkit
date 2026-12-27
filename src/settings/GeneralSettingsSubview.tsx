import { FolderOpen, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSettings, type Language } from './useSettings';

// src/settings/GeneralSettingsSubview.tsx
// Language picker + startup behaviour + default output directory.

const LANGUAGES: { value: Language; label: string }[] = [
  { value: 'zh', label: '简体中文' },
  { value: 'en', label: 'English' },
];

const cardClass = 'rounded-[var(--radius-lg)] border p-4';
const cardStyle = {
  borderColor: 'var(--color-border-subtle)',
  backgroundColor: 'var(--color-surface)',
} as const;

export default function GeneralSettingsSubview() {
  const { t } = useTranslation();
  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  const restoreLastModule = useSettings((s) => s.restoreLastModule);
  const setRestoreLastModule = useSettings((s) => s.setRestoreLastModule);
  const defaultOutputDir = useSettings((s) => s.defaultOutputDir);
  const setDefaultOutputDir = useSettings((s) => s.setDefaultOutputDir);

  const pickOutputDir = async () => {
    // @tauri-apps/plugin-dialog open() — safe to no-op outside Tauri.
    try {
      const { open } = await import('../lib/dialog');
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected === 'string' && selected.length > 0) {
        setDefaultOutputDir(selected);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[settings] dialog unavailable:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* ----- Language ----- */}
      <section>
        <h3
          className="mb-3 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          <Languages size={14} /> {t('settings.language')}
        </h3>
        <div className={`${cardClass} space-y-3`} style={cardStyle}>
          <div className="text-[13px] font-medium" style={{ color: 'var(--color-text)' }}>
            {t('settings.interfaceLanguage')}
          </div>
          <div className="flex gap-3">
            {LANGUAGES.map((opt) => {
              const active = language === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setLanguage(opt.value)}
                  className="flex-1 rounded-[var(--radius-md)] border px-3 py-2 text-[13px] transition-colors"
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
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ----- Startup behaviour ----- */}
      <section>
        <h3
          className="mb-3 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {t('settings.sectionStartup')}
        </h3>
        <label
          className={`${cardClass} flex cursor-pointer items-center gap-3`}
          style={cardStyle}
        >
          <input
            type="checkbox"
            checked={restoreLastModule}
            onChange={(e) => setRestoreLastModule(e.target.checked)}
            className="h-4 w-4"
            style={{ accentColor: 'var(--color-accent)' }}
          />
          <div>
            <div
              className="text-[13px] font-medium"
              style={{ color: 'var(--color-text)' }}
            >
              {t('settings.startupRestore')}
            </div>
            <div
              className="text-[11px]"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {t('settings.startupRestoreHint')}
            </div>
          </div>
        </label>
      </section>

      {/* ----- Default output directory ----- */}
      <section>
        <h3
          className="mb-3 text-[12px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--color-text-subtle)' }}
        >
          {t('settings.defaultOutputDir')}
        </h3>
        <div className={`${cardClass} space-y-2`} style={cardStyle}>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={defaultOutputDir}
              onChange={(e) => setDefaultOutputDir(e.target.value)}
              placeholder={t('settings.outputDirPlaceholder')}
              className="min-w-0 flex-1 rounded-[var(--radius-md)] border px-3 py-1.5 text-[13px] outline-none"
              style={{
                borderColor: 'var(--color-border-subtle)',
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
            />
            <button
              type="button"
              onClick={pickOutputDir}
              className="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] transition-colors hover:bg-[var(--color-hover)]"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              <FolderOpen size={14} />
              {t('common.browse')}
            </button>
          </div>
          <div
            className="text-[11px]"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            {t('settings.outputDirHint')}
          </div>
        </div>
      </section>
    </div>
  );
}
