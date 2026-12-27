import { useMemo, useState } from 'react';
import { Boxes, Puzzle, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { REGISTRY } from '../../registry/registry';
import { groupColorForCategory } from '../../registry/categoryStyle';
import { useModulePrefs } from '../../store/useModulePrefs';
import { useNavigation } from '../../store/useNavigation';
import type { ConverterModule } from '../../registry/definition';

// src/modules/plugins-center/PluginsCenterPage.tsx
// Module & extension manager. Replaces the old roadmap placeholder with a
// working surface: every registered module is listed with its metadata and
// can be disabled (hidden from sidebar / home / palette) or reopened.

interface ModuleCardProps {
  mod: ConverterModule;
  enabled: boolean;
  locked?: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

function ModuleCard({ mod, enabled, locked, onToggle, onOpen }: ModuleCardProps) {
  const { t } = useTranslation();
  const color = groupColorForCategory(mod.category);
  const Icon = mod.icon;
  const version = mod.metadata?.version;
  const permissions = mod.metadata?.permissions ?? [];

  return (
    <div
      className="flex flex-col gap-3 rounded-[var(--radius-lg)] border p-4 transition-opacity"
      style={{
        borderColor: 'var(--color-border-subtle)',
        backgroundColor: 'var(--color-surface)',
        opacity: enabled ? 1 : 0.6,
      }}
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: color.soft }}
        >
          <Icon size={17} style={{ color: color.fg }} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="truncate text-[13px] font-semibold"
              style={{ color: 'var(--color-text)' }}
            >
              {t(`modules.${mod.id}.title`, mod.title)}
            </span>
            <span
              className="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text-subtle)',
              }}
            >
              {t('plugins.builtin')}
            </span>
          </div>
          <p
            className="mt-0.5 line-clamp-2 text-[12px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {t(`modules.${mod.id}.desc`, {
              defaultValue: mod.description ?? '',
            })}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="rounded px-1.5 py-0.5 text-[10px]"
          style={{
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text-subtle)',
          }}
        >
          {t(`nav.${mod.category}`)}
        </span>
        {version && (
          <span
            className="rounded px-1.5 py-0.5 text-[10px]"
            style={{
              backgroundColor: 'var(--color-surface-2)',
              color: 'var(--color-text-subtle)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            v{version}
          </span>
        )}
        {permissions.length === 0 ? (
          <span className="text-[10px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('plugins.noPermissions')}
          </span>
        ) : (
          permissions.map((p) => (
            <span
              key={p}
              className="rounded px-1.5 py-0.5 text-[10px]"
              style={{
                backgroundColor: 'var(--color-warning-soft)',
                color: 'var(--color-warning)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {p}
            </span>
          ))
        )}
      </div>

      <div
        className="mt-auto flex items-center justify-between gap-2 border-t pt-3"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        <button
          type="button"
          onClick={onOpen}
          className="rounded-[var(--radius-md)] px-2 py-1 text-[12px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
          style={{ color: 'var(--color-accent)' }}
        >
          {t('plugins.open')}
        </button>
        {locked ? (
          <span
            className="rounded-[var(--radius-full)] px-2 py-1 text-[11px]"
            style={{
              backgroundColor: 'var(--color-surface-2)',
              color: 'var(--color-text-subtle)',
            }}
          >
            {t('plugins.protected')}
          </span>
        ) : (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={onToggle}
            className="flex items-center gap-2 rounded-[var(--radius-full)] px-2 py-1 text-[11px] transition-colors duration-150"
            style={{
              backgroundColor: enabled ? 'var(--color-accent-soft)' : 'var(--color-surface-2)',
              color: enabled ? 'var(--color-accent)' : 'var(--color-text-subtle)',
            }}
          >
            <span
              className="relative block h-4 w-7 rounded-full transition-colors"
              style={{
                backgroundColor: enabled ? 'var(--color-accent)' : 'var(--color-border-strong)',
              }}
            >
              <span
                className="absolute top-0.5 block h-3 w-3 rounded-full transition-all"
                style={{ left: enabled ? 14 : 2, backgroundColor: '#fff' }}
              />
            </span>
            {enabled ? t('plugins.disable') : t('plugins.enable')}
          </button>
        )}
      </div>
    </div>
  );
}

export default function PluginsCenterPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const disabled = useModulePrefs((s) => s.disabled);
  const toggle = useModulePrefs((s) => s.toggle);
  const setActiveModule = useNavigation((s) => s.setActiveModule);

  const modules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return REGISTRY.entries;
    return REGISTRY.entries.filter((m) => {
      const title = t(`modules.${m.id}.title`, m.title).toLowerCase();
      const desc = t(`modules.${m.id}.desc`, m.description ?? '').toLowerCase();
      return (
        title.includes(q) ||
        desc.includes(q) ||
        m.id.includes(q) ||
        m.formats.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [query, t]);

  const total = REGISTRY.entries.length;
  const enabledCount = total - disabled.length;

  return (
    <div className="mx-auto w-full max-w-[1080px] px-8 py-8">
      <header className="mb-6 flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Boxes size={20} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] font-semibold" style={{ color: 'var(--color-text)' }}>
            {t('modules.plugins-center.title', '插件中心')}
          </h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
            {t('plugins.desc')}
          </p>
        </div>
      </header>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div
          className="flex h-8 min-w-[220px] flex-1 items-center gap-2 rounded-[var(--radius-md)] px-2.5"
          style={{ backgroundColor: 'var(--color-surface-2)' }}
        >
          <Search size={14} style={{ color: 'var(--color-text-subtle)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('plugins.searchPlaceholder')}
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:opacity-60"
            style={{ color: 'var(--color-text)' }}
          />
        </div>
        <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
          <span>{t('plugins.total', { count: total })}</span>
          <span style={{ color: 'var(--color-border-strong)' }}>·</span>
          <span style={{ color: 'var(--color-success)' }}>
            {t('plugins.enabled', { count: enabledCount })}
          </span>
          {disabled.length > 0 && (
            <>
              <span style={{ color: 'var(--color-border-strong)' }}>·</span>
              <span>{t('plugins.disabled', { count: disabled.length })}</span>
            </>
          )}
        </div>
      </div>

      {modules.length === 0 ? (
        <div
          className="rounded-[var(--radius-lg)] border p-8 text-center text-[13px]"
          style={{
            borderColor: 'var(--color-border-subtle)',
            color: 'var(--color-text-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          {t('plugins.empty')}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {modules.map((mod) => (
            <ModuleCard
              key={mod.id}
              mod={mod}
              enabled={!disabled.includes(mod.id)}
              locked={mod.id === 'plugins-center'}
              onToggle={() => toggle(mod.id)}
              onOpen={() => setActiveModule(mod.id)}
            />
          ))}
        </div>
      )}

      <section className="mt-10">
        <h2
          className="mb-3 flex items-center gap-2 text-[13px] font-semibold"
          style={{ color: 'var(--color-text)' }}
        >
          <Puzzle size={14} style={{ color: 'var(--color-text-subtle)' }} />
          {t('plugins.thirdPartyTitle')}
        </h2>
        <div
          className="rounded-[var(--radius-lg)] border p-5"
          style={{
            borderColor: 'var(--color-border-subtle)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <div className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
            {t('plugins.thirdPartyEmpty')}
          </div>
          <p className="mt-1.5 max-w-[640px] text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('plugins.thirdPartyHint')}
          </p>
        </div>
      </section>
    </div>
  );
}
