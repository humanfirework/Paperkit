import { lazy, Suspense, useMemo, useState } from 'react';
import { motion, type Variants } from 'framer-motion';
import { ChevronDown, Info, Search, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ConverterModule, ModuleCategory } from '../registry/definition';
import { useCommandPalette } from '../command-palette/useCommandPalette';
import { useNavigation } from '../store/useNavigation';
import { groupColorForCategory, SUPER_GROUPS } from '../registry/categoryStyle';
import { useReducedMotion } from '../lib/useReducedMotion';
import { isTauriRuntime } from '../lib/dialog';

// src/pages/Home.tsx
// Landing page: a light greeting (no hero card, no gradients, no particles),
// a recent-modules strip, four grouped module grids with uniform cards, and
// a collapsed "module graph" disclosure at the bottom.
//
// The 3D graph is lazy-loaded and closed by default so three.js never enters
// the first paint.

const ModuleGraph3D = lazy(() => import('./ModuleGraph3D'));

interface HomeProps {
  modulesByCategory: Record<ModuleCategory, ConverterModule[]>;
  onSelectModule: (id: string) => void;
}

const greetingKey = (): string => {
  const h = new Date().getHours();
  if (h < 6) return 'home.greetingNight';
  if (h < 12) return 'home.greetingMorning';
  if (h < 18) return 'home.greetingAfternoon';
  return 'home.greetingEvening';
};

const grid: Variants = {
  hidden: { opacity: 1 },
  visible: { transition: { staggerChildren: 0.022, delayChildren: 0.02 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
  },
};

function FilterChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] transition-colors duration-150"
      style={{
        color: active ? 'var(--color-accent)' : 'var(--color-text-muted)',
        backgroundColor: active ? 'var(--color-accent-soft)' : 'var(--color-surface)',
        boxShadow: active
          ? 'inset 0 0 0 1px var(--color-accent)'
          : 'inset 0 0 0 1px var(--color-border-subtle)',
        fontWeight: active ? 500 : 400,
      }}
    >
      <span>{label}</span>
      <span className="text-[11px] tnum" style={{ opacity: 0.65 }}>
        {count}
      </span>
    </button>
  );
}

function ModuleGrid({
  modules,
  onSelectModule,
  reduced,
}: {
  modules: ConverterModule[];
  onSelectModule: (id: string) => void;
  reduced: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {modules.map((mod) => {
        const Icon = mod.icon;
        const color = groupColorForCategory(mod.category);
        return (
          <motion.button
            key={mod.id}
            type="button"
            variants={item}
            onClick={() => onSelectModule(mod.id)}
            whileHover={
              reduced ? undefined : { y: -1, transition: { duration: 0.12 } }
            }
            whileTap={reduced ? undefined : { scale: 0.995 }}
            className="group flex h-[112px] flex-col overflow-hidden rounded-[var(--radius-lg)] p-3.5 text-left transition-colors duration-150 hover:border-[var(--color-border-strong)]"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border-subtle)',
            }}
          >
            <span
              className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[var(--radius-md)]"
              style={{ backgroundColor: color.soft }}
            >
              <Icon size={16} style={{ color: color.fg }} />
            </span>
            <span
              className="mt-2.5 block truncate text-[13px] font-medium"
              style={{ color: 'var(--color-text)' }}
            >
              {t(`modules.${mod.id}.title`, mod.title)}
            </span>
            <span
              className="mt-0.5 block truncate text-[12px]"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {t(`modules.${mod.id}.desc`, {
                defaultValue: mod.description ?? '',
              })}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}

export default function Home({ modulesByCategory, onSelectModule }: HomeProps) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const openPalette = useCommandPalette((s) => s.open);
  const recentModules = useNavigation((s) => s.recentModules);
  const [graphOpen, setGraphOpen] = useState(false);
  const [filterCategory, setFilterCategory] = useState<ModuleCategory | 'all'>('all');

  const allModules = useMemo(() => {
    const out: ConverterModule[] = [];
    for (const group of SUPER_GROUPS) {
      for (const cat of group.categories) {
        out.push(...(modulesByCategory[cat] ?? []));
      }
    }
    return out;
  }, [modulesByCategory]);

  const visibleGroups = useMemo(
    () =>
      SUPER_GROUPS.map((group) => {
        const subCategories = group.categories
          .map((category) => ({
            category,
            modules: (modulesByCategory[category] ?? []).filter(
              (m) => m.id !== 'ai-assistant',
            ),
          }))
          .filter((c) => c.modules.length > 0);
        return {
          group,
          subCategories,
          modules: subCategories.flatMap((c) => c.modules),
        };
      }).filter((g) => g.modules.length > 0),
    [modulesByCategory],
  );

  // Every non-empty category in navigation order — powers the filter chips
  // and the sub-headings inside multi-category groups (媒体 → 图片/视频/音频).
  const categoryFilters = useMemo(() => {
    const counts = new Map<ModuleCategory, number>();
    for (const g of visibleGroups) {
      for (const sub of g.subCategories) {
        counts.set(sub.category, sub.modules.length);
      }
    }
    return SUPER_GROUPS.flatMap((g) => g.categories)
      .filter((c) => (counts.get(c) ?? 0) > 0)
      .map((category) => ({ category, count: counts.get(category) ?? 0 }));
  }, [visibleGroups]);

  const activeFilter: ModuleCategory | 'all' =
    filterCategory !== 'all' &&
    categoryFilters.some((c) => c.category === filterCategory)
      ? filterCategory
      : 'all';

  const visibleTotal = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.modules.length, 0),
    [visibleGroups],
  );

  const filteredModules = useMemo(
    () =>
      activeFilter === 'all'
        ? []
        : (modulesByCategory[activeFilter] ?? []).filter(
            (m) => m.id !== 'ai-assistant',
          ),
    [activeFilter, modulesByCategory],
  );

  const recent = useMemo(
    () =>
      recentModules
        .map((id) => allModules.find((m) => m.id === id))
        .filter((m): m is ConverterModule => Boolean(m))
        .slice(0, 4),
    [recentModules, allModules],
  );

  const totalModules = allModules.length;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-8 pb-16 pt-8">
      {/* ===== Greeting ===== */}
      <motion.header
        initial={reduced ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="mb-7 flex items-end justify-between gap-4"
      >
        <div className="min-w-0">
          <h1
            className="font-display text-[24px]"
            style={{
              color: 'var(--color-text)',
              letterSpacing: 'var(--tracking-display)',
              lineHeight: 1.3,
            }}
          >
            {t(greetingKey())}
          </h1>
          <p
            className="mt-1 text-[13px]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {t('home.subtitle', {
              modules: totalModules,
              groups: visibleGroups.length,
              defaultValue: '{{modules}} 个工具 · {{groups}} 个分组',
            })}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectModule('ai-assistant')}
            className="flex h-[30px] items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-2)]"
            style={{
              color: 'var(--group-ai-fg)',
              backgroundColor: 'var(--color-surface)',
              boxShadow: 'inset 0 0 0 1px var(--color-border-subtle)',
            }}
          >
            <Sparkles size={13} />
            <span className="hidden sm:inline">
              {t('nav.aiAssistant', 'AI 助手')}
            </span>
          </button>
          <button
            type="button"
            onClick={openPalette}
            className="hidden h-[30px] shrink-0 items-center gap-2 rounded-[var(--radius-md)] px-2.5 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-2)] sm:flex"
            style={{
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-surface)',
              boxShadow: 'inset 0 0 0 1px var(--color-border-subtle)',
            }}
          >
            <Search size={13} />
            <span>{t('home.searchHint', '搜索')}</span>
            <kbd
              className="rounded px-1 py-0.5 text-[10px]"
              style={{
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text-subtle)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}
            </kbd>
          </button>
        </div>
      </motion.header>

      {/* ===== Browser preview notice ===== */}
      {!isTauriRuntime() && (
        <div
          className="mb-6 flex items-start gap-2 rounded-[var(--radius-md)] px-3 py-2 text-[12px]"
          style={{
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text-muted)',
          }}
        >
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>{t('home.browserPreview')}</span>
        </div>
      )}

      {/* ===== Recent modules ===== */}
      {recent.length > 0 && (
        <div className="mb-8">
          <div
            className="mb-2 text-[11px] font-semibold uppercase"
            style={{
              color: 'var(--color-text-subtle)',
              letterSpacing: 'var(--tracking-caps)',
            }}
          >
            {t('home.recent', '最近使用')}
          </div>
          <div className="flex flex-wrap gap-2">
            {recent.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onSelectModule(mod.id)}
                  className="flex h-7 items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-[12px] transition-colors duration-150 hover:bg-[var(--color-surface-2)]"
                  style={{
                    color: 'var(--color-text-muted)',
                    backgroundColor: 'var(--color-surface)',
                    boxShadow: 'inset 0 0 0 1px var(--color-border-subtle)',
                  }}
                >
                  <Icon size={13} />
                  <span className="max-w-[140px] truncate">
                    {t(`modules.${mod.id}.title`, mod.title)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===== Category filter chips ===== */}
      {categoryFilters.length > 1 && visibleGroups.length > 1 && (
        <div
          className="mb-7 flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={t('home.filterByCategory', '按分类筛选')}
        >
          <FilterChip
            active={activeFilter === 'all'}
            label={t('home.allCategories', '全部')}
            count={visibleTotal}
            onClick={() => setFilterCategory('all')}
          />
          {categoryFilters.map(({ category, count }) => (
            <FilterChip
              key={category}
              active={activeFilter === category}
              label={t(`nav.${category}`, category)}
              count={count}
              onClick={() => setFilterCategory(category)}
            />
          ))}
        </div>
      )}

      {/* ===== Empty state ===== */}
      {visibleGroups.length === 0 && (
        <div
          className="rounded-[var(--radius-lg)] p-6 text-[13px]"
          style={{
            color: 'var(--color-text-muted)',
            backgroundColor: 'var(--color-surface)',
            boxShadow: 'inset 0 0 0 1px var(--color-border-subtle)',
          }}
        >
          {t('home.emptyHint')}
        </div>
      )}

      {/* ===== Filtered single-category view ===== */}
      {activeFilter !== 'all' && (
        <motion.section
          key={`filter-${activeFilter}`}
          variants={grid}
          initial={reduced ? false : 'hidden'}
          animate="visible"
          className="mb-9"
        >
          <div className="mb-3 flex items-baseline gap-2">
            <h2
              className="text-[13px] font-semibold"
              style={{ color: 'var(--color-text)' }}
            >
              {t(`nav.${activeFilter}`, activeFilter)}
            </h2>
            <span
              className="text-[12px] tnum"
              style={{ color: 'var(--color-text-subtle)' }}
            >
              {filteredModules.length}
            </span>
          </div>
          <ModuleGrid
            modules={filteredModules}
            onSelectModule={onSelectModule}
            reduced={reduced}
          />
        </motion.section>
      )}

      {/* ===== Grouped module grids (with category sub-headings) ===== */}
      {activeFilter === 'all' &&
        visibleGroups.map(({ group, subCategories, modules }) => {
          return (
            <motion.section
              key={group.id}
              variants={grid}
              initial={reduced ? false : 'hidden'}
              animate="visible"
              className="mb-9"
            >
              <div className="mb-3 flex items-baseline gap-2">
                <h2
                  className="text-[13px] font-semibold"
                  style={{ color: 'var(--color-text)' }}
                >
                  {t(group.labelKey, group.fallbackLabel)}
                </h2>
                <span
                  className="text-[12px] tnum"
                  style={{ color: 'var(--color-text-subtle)' }}
                >
                  {modules.length}
                </span>
              </div>

              {subCategories.length > 1 ? (
                subCategories.map(({ category, modules: catModules }) => (
                  <div key={category} className="mb-5 last:mb-0">
                    <div className="mb-2 flex items-baseline gap-2 pl-0.5">
                      <h3
                        className="text-[12px] font-medium"
                        style={{ color: 'var(--color-text-muted)' }}
                      >
                        {t(`nav.${category}`, category)}
                      </h3>
                      <span
                        className="text-[11px] tnum"
                        style={{ color: 'var(--color-text-subtle)' }}
                      >
                        {catModules.length}
                      </span>
                    </div>
                    <ModuleGrid
                      modules={catModules}
                      onSelectModule={onSelectModule}
                      reduced={reduced}
                    />
                  </div>
                ))
              ) : (
                <ModuleGrid
                  modules={modules}
                  onSelectModule={onSelectModule}
                  reduced={reduced}
                />
              )}
            </motion.section>
          );
        })}

      {/* ===== Module graph (collapsed by default) ===== */}
      {totalModules > 0 && (
        <section
          className="mt-12 border-t pt-6"
          style={{ borderColor: 'var(--color-border-subtle)' }}
        >
          <button
            type="button"
            onClick={() => setGraphOpen((v) => !v)}
            aria-expanded={graphOpen}
            className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] px-1 py-1 text-left transition-colors duration-150 hover:bg-[var(--color-hover)]"
          >
            <span className="flex min-w-0 flex-col">
              <span
                className="text-[13px] font-semibold"
                style={{ color: 'var(--color-text)' }}
              >
                {t('home.exploreGraph', '模块图谱')}
              </span>
              <span
                className="text-[12px]"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                {t('home.exploreGraphHint', '可视化查看模块之间的关联')}
              </span>
            </span>
            <ChevronDown
              size={16}
              className="shrink-0 transition-transform duration-150"
              style={{
                color: 'var(--color-text-subtle)',
                transform: graphOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              }}
            />
          </button>

          {graphOpen && (
            <div className="mt-4">
              <Suspense
                fallback={
                  <div
                    className="flex h-[420px] items-center justify-center rounded-[var(--radius-xl)] text-[12px]"
                    style={{
                      color: 'var(--color-text-subtle)',
                      backgroundColor: 'var(--color-surface)',
                      boxShadow: 'inset 0 0 0 1px var(--color-border-subtle)',
                    }}
                  >
                    {t('common.loading', '加载中…')}
                  </div>
                }
              >
                <ModuleGraph3D
                  modules={allModules}
                  onSelectModule={onSelectModule}
                />
              </Suspense>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
