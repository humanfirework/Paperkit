import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pin,
  PinOff,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { ConverterModule, ModuleCategory } from '../registry/definition';
import { useSettings } from '../settings';
import { useSidebar } from '../store/useSidebar';
import { useNavigation } from '../store/useNavigation';
import { useCommandPalette } from '../command-palette/useCommandPalette';
import { matchCommand } from '../command-palette/fuzzyMatch';
import { useReducedMotion } from '../lib/useReducedMotion';
import {
  SIDEBAR_FIXED,
  SUPER_GROUPS,
  categoryColor,
  superGroupForCategory,
} from '../registry/categoryStyle';

// src/shell/Sidebar.tsx
// 240px navigation rail (56px when collapsed).
//
// Layout:
//   搜索框 + 折叠按钮
//   首页 / AI 助手            ← fixed destinations
//   启动器 / 媒体 / 文档 / 工具  ← accordion, one group open at a time
//   快速入口 (pinned + recent, max 3)
//   设置
//
// Visual language: single accent, no category colours, no coloured left
// bars. Rows are 30px capsules; hover uses --color-hover, the active row
// uses --color-active + 500 weight + an accent icon. Group headers are
// 11px caps labels with a tabular count, so 19 modules never read as a
// wall of text.

export interface SidebarProps {
  modulesByCategory: Record<ModuleCategory, ConverterModule[]>;
  activeModuleId: string | null;
  onSelectModule: (id: string) => void;
}

const EXPANDED_WIDTH = 240;
const COLLAPSED_WIDTH = 56;
const QUICK_ACCESS_LIMIT = 3;

interface ModuleRowProps {
  mod: ConverterModule;
  active: boolean;
  collapsed: boolean;
  onSelect: (id: string) => void;
  onPin: (id: string) => void;
  pinned: boolean;
  label: string;
  /** Optional breadcrumb (e.g. group › category) shown below search results. */
  subtitle?: string;
}

function ModuleRow({
  mod,
  active,
  collapsed,
  onSelect,
  onPin,
  pinned,
  label,
  subtitle,
}: ModuleRowProps) {
  const Icon = mod.icon;

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => onSelect(mod.id)}
        title={label}
        aria-label={label}
        className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150 hover:bg-[var(--color-hover)]"
        style={{
          color: active ? 'var(--color-accent)' : 'var(--color-text-muted)',
          backgroundColor: active ? 'var(--color-active)' : undefined,
        }}
      >
        <Icon size={16} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(mod.id)}
      title={subtitle ? `${label} · ${subtitle}` : label}
      className={`group flex w-full items-center gap-2 rounded-[var(--radius-md)] px-2 text-left text-[13px] transition-colors duration-150 hover:bg-[var(--color-hover)] ${
        subtitle ? 'min-h-[42px] py-1' : 'h-[30px]'
      }`}
      style={{
        color: active ? 'var(--color-text)' : 'var(--color-text-muted)',
        backgroundColor: active ? 'var(--color-active)' : undefined,
        fontWeight: active ? 500 : 400,
      }}
    >
      <Icon
        size={16}
        className="shrink-0"
        style={{ color: active ? 'var(--color-accent)' : 'currentColor' }}
      />
      {subtitle ? (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate">{label}</span>
          <span
            className="truncate text-[10px] font-normal"
            style={{ color: 'var(--color-text-subtle)' }}
          >
            {subtitle}
          </span>
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate">{label}</span>
      )}
      {pinned ? (
        <span
          className="flex h-4 w-4 shrink-0 items-center justify-center group-hover:hidden"
          style={{ color: 'var(--color-text-subtle)' }}
          aria-hidden
        >
          <Pin size={10} fill="currentColor" />
        </span>
      ) : null}
      <span
        role="button"
        tabIndex={-1}
        onClick={(e) => {
          e.stopPropagation();
          onPin(mod.id);
        }}
        className="hidden h-5 w-5 shrink-0 items-center justify-center rounded group-hover:flex hover:bg-[var(--color-surface-3)]"
        style={{ color: 'var(--color-text-subtle)' }}
        title={pinned ? 'Unpin' : 'Pin'}
      >
        {pinned ? <PinOff size={11} /> : <Pin size={11} />}
      </span>
    </button>
  );
}

interface GroupHeaderProps {
  count: number;
  open: boolean;
  onToggle: () => void;
  label: string;
}

function GroupHeader({ count, open, onToggle, label }: GroupHeaderProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="group flex h-7 w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 text-left transition-colors duration-150 hover:bg-[var(--color-hover)]"
    >
      <span
        className="flex-1 truncate text-[11px] font-semibold uppercase"
        style={{
          color: 'var(--color-text-subtle)',
          letterSpacing: 'var(--tracking-caps)',
        }}
      >
        {label}
      </span>
      <span
        className="text-[11px] tnum"
        style={{ color: 'var(--color-text-subtle)' }}
      >
        {count}
      </span>
      <ChevronDown
        size={13}
        className="shrink-0 transition-transform duration-150"
        style={{
          color: 'var(--color-text-subtle)',
          transform: open ? 'rotate(0deg)' : 'rotate(-90deg)',
          opacity: open ? 1 : 0.5,
        }}
      />
    </button>
  );
}

export default function Sidebar({
  modulesByCategory,
  activeModuleId,
  onSelectModule,
}: SidebarProps) {
  const openSettings = useSettings((s) => s.open);
  const openPalette = useCommandPalette((s) => s.open);
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const storedCollapsed = useSidebar((s) => s.collapsed);
  const toggleCollapsed = useSidebar((s) => s.toggleCollapsed);
  // On narrow viewports the rail is forced to its 56px icon state so the
  // content column keeps a usable width (the desktop app is not expected to
  // run this narrow, but the layout must not break).
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const collapsed = storedCollapsed || narrow;
  const query = useSidebar((s) => s.query);
  const setQuery = useSidebar((s) => s.setQuery);
  const expandedGroupIds = useSidebar((s) => s.expandedGroupIds);
  const toggleGroup = useSidebar((s) => s.toggleGroup);
  const expandGroup = useSidebar((s) => s.expandGroup);
  const expandAll = useSidebar((s) => s.expandAll);
  const collapseAll = useSidebar((s) => s.collapseAll);
  const pinnedModules = useNavigation((s) => s.pinnedModules);
  const recentModules = useNavigation((s) => s.recentModules);
  const togglePin = useNavigation((s) => s.togglePin);
  const setActiveModule = useNavigation((s) => s.setActiveModule);

  // Flat module list in navigation order — used for quick access + search.
  const allModules = useMemo(() => {
    const out: ConverterModule[] = [];
    for (const group of SUPER_GROUPS) {
      for (const cat of group.categories) {
        out.push(...(modulesByCategory[cat] ?? []));
      }
    }
    return out;
  }, [modulesByCategory]);

  const modulesByGroup = useMemo(() => {
    const map = new Map<string, ConverterModule[]>();
    for (const group of SUPER_GROUPS) {
      const list: ConverterModule[] = [];
      for (const cat of group.categories) {
        list.push(...(modulesByCategory[cat] ?? []));
      }
      // AI Assistant is a fixed destination above the groups — don't list
      // it twice under "启动器".
      map.set(
        group.id,
        list.filter((m) => m.id !== 'ai-assistant'),
      );
    }
    return map;
  }, [modulesByCategory]);

  // Expand the group that owns the active module without collapsing any
  // group the user already opened — multi-open navigation stays stable.
  useEffect(() => {
    if (!activeModuleId) return;
    const mod = allModules.find((m) => m.id === activeModuleId);
    if (!mod) return;
    const group = superGroupForCategory(mod.category);
    if (group) expandGroup(group.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModuleId]);

  // Pinned first, then recent — capped to three so the section stays a
  // convenience rather than a second module list.
  const quickAccessModules = useMemo(() => {
    const seen = new Set<string>();
    const out: ConverterModule[] = [];
    for (const id of [...pinnedModules, ...recentModules]) {
      if (seen.has(id)) continue;
      seen.add(id);
      const mod = allModules.find((m) => m.id === id);
      if (mod) out.push(mod);
      if (out.length >= QUICK_ACCESS_LIMIT) break;
    }
    return out;
  }, [pinnedModules, recentModules, allModules]);

  const filteredModules = useMemo(() => {
    const q = query.trim();
    if (!q) return null;
    const out: ConverterModule[] = [];
    for (const mod of allModules) {
      const label = t(`modules.${mod.id}.title`, mod.title);
      const desc = t(`modules.${mod.id}.desc`, mod.description ?? '');
      const keywords = [...(mod.metadata?.tags ?? []), ...mod.formats];
      const { matched } = matchCommand(q, label, desc, keywords);
      if (matched) out.push(mod);
    }
    return out;
  }, [query, allModules, t]);

  const hasFilter = query.trim().length > 0;
  const width = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
  const homeActive = activeModuleId === null;

  return (
    <motion.aside
      className="relative flex h-full shrink-0 flex-col overflow-hidden border-r"
      style={{
        width,
        borderColor: 'var(--color-border-subtle)',
        backgroundColor: 'var(--color-surface-sunken)',
      }}
      animate={{ width }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* ===== Search + collapse toggle ===== */}
      {collapsed ? (
        <div className="flex shrink-0 flex-col items-center gap-1 px-2 py-2">
          <button
            type="button"
            onClick={openPalette}
            title={t('commandPalette.placeholder')}
            aria-label={t('commandPalette.placeholder')}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Search size={16} />
          </button>
          <button
            type="button"
            onClick={toggleCollapsed}
            title={t('sidebar.expand')}
            aria-label={t('sidebar.expand')}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)', display: narrow ? 'none' : undefined }}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1 px-2 py-2">
          <div
            className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] px-2 transition-shadow"
            style={{
              backgroundColor: 'var(--color-surface-2)',
              boxShadow: hasFilter
                ? 'inset 0 0 0 1px var(--color-accent)'
                : 'inset 0 0 0 1px transparent',
            }}
          >
            <Search
              size={14}
              className="shrink-0"
              style={{
                color: hasFilter
                  ? 'var(--color-accent)'
                  : 'var(--color-text-subtle)',
              }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('sidebar.searchPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:opacity-60"
              style={{ color: 'var(--color-text)' }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const first = filteredModules?.[0];
                  if (first) {
                    onSelectModule(first.id);
                    setQuery('');
                  }
                } else if (e.key === 'Escape') {
                  setQuery('');
                }
              }}
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('common.clear')}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors hover:bg-[var(--color-surface-3)]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <X size={12} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            title={t('sidebar.collapse')}
            aria-label={t('sidebar.collapse')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <ChevronRight size={15} className="rotate-180" />
          </button>
        </div>
      )}

      {/* ===== Navigation ===== */}
      <nav className="flex-1 overflow-y-auto px-2 pb-2">
        {/* Fixed destinations */}
        <div className={collapsed ? 'flex flex-col items-center gap-1' : 'flex flex-col gap-0.5'}>
          {SIDEBAR_FIXED.map((item) => {
            const Icon = item.icon;
            const isHome = item.id === 'home';
            const active = isHome
              ? homeActive
              : activeModuleId === item.id;
            const label = t(item.labelKey, item.fallbackLabel);
            const onClick = () => {
              if (isHome) setActiveModule(null);
              else onSelectModule(item.id);
            };
            if (collapsed) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={onClick}
                  title={label}
                  aria-label={label}
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
                  style={{
                    color: active
                      ? 'var(--color-accent)'
                      : 'var(--color-text-muted)',
                    backgroundColor: active ? 'var(--color-active)' : undefined,
                  }}
                >
                  <Icon size={16} />
                </button>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                onClick={onClick}
                className="flex h-[30px] w-full items-center gap-2 rounded-[var(--radius-md)] px-2 text-left text-[13px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
                style={{
                  color: active
                    ? 'var(--color-text)'
                    : 'var(--color-text-muted)',
                  backgroundColor: active ? 'var(--color-active)' : undefined,
                  fontWeight: active ? 500 : 400,
                }}
              >
                <Icon
                  size={16}
                  className="shrink-0"
                  style={{
                    color: active
                      ? 'var(--color-accent)'
                      : item.id === 'ai-assistant'
                        ? 'var(--group-ai-fg)'
                        : 'currentColor',
                  }}
                />
                <span className="min-w-0 flex-1 truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Divider */}
        <div
          className={collapsed ? 'mx-auto my-2 h-px w-6' : 'my-3 h-px'}
          style={{ backgroundColor: 'var(--color-border-subtle)' }}
        />

        {/* Search results replace the accordion entirely */}
        {hasFilter && filteredModules ? (
          <div className={collapsed ? 'flex flex-col items-center gap-1' : 'flex flex-col gap-0.5'}>
            {filteredModules.map((mod) => {
              const sg = superGroupForCategory(mod.category);
              const groupLabel = sg ? t(sg.labelKey, sg.fallbackLabel) : '';
              const catLabel = t(`nav.${mod.category}`, mod.category);
              return (
                <ModuleRow
                  key={mod.id}
                  mod={mod}
                  active={mod.id === activeModuleId}
                  collapsed={collapsed}
                  onSelect={onSelectModule}
                  onPin={togglePin}
                  pinned={pinnedModules.includes(mod.id)}
                  label={t(`modules.${mod.id}.title`, mod.title)}
                  subtitle={
                    collapsed
                      ? undefined
                      : groupLabel && groupLabel !== catLabel
                        ? `${groupLabel} › ${catLabel}`
                        : catLabel
                  }
                />
              );
            })}
            {filteredModules.length === 0 && (
              <div
                className="flex flex-col items-center gap-1 px-2 py-6 text-center"
                style={{ color: 'var(--color-text-subtle)' }}
              >
                <Search size={16} />
                <div className="text-[11px]">{t('sidebar.noMatches')}</div>
              </div>
            )}
          </div>
        ) : (
          <div className={collapsed ? 'flex flex-col items-center gap-1' : 'flex flex-col gap-1'}>
            {!collapsed && (
              <div className="mb-0.5 flex items-center justify-between px-2 pb-1">
                <span
                  className="text-[11px] font-semibold uppercase"
                  style={{
                    color: 'var(--color-text-subtle)',
                    letterSpacing: 'var(--tracking-caps)',
                  }}
                >
                  {t('sidebar.allCategories', '工具分类')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (SUPER_GROUPS.every((g) => expandedGroupIds.includes(g.id))) {
                      collapseAll();
                    } else {
                      expandAll(SUPER_GROUPS.map((g) => g.id));
                    }
                  }}
                  className="text-[11px] transition-colors hover:underline"
                  style={{ color: 'var(--color-accent)' }}
                >
                  {SUPER_GROUPS.every((g) => expandedGroupIds.includes(g.id))
                    ? t('home.collapseAll', '收起全部')
                    : t('home.expandAll', '展开全部')}
                </button>
              </div>
            )}
            {SUPER_GROUPS.map((group) => {
              const items = modulesByGroup.get(group.id) ?? [];
              if (items.length === 0) return null;
              const open = expandedGroupIds.includes(group.id);
              const label = t(group.labelKey, group.fallbackLabel);
              // Split the group into its real categories (图片/视频/音频 inside
              // 媒体, 文档/归档 inside 文档) and label them when there is more
              // than one — otherwise 10 mixed rows read as an undifferentiated
              // wall of tools.
              const catGroups = group.categories
                .map((cat) => ({
                  cat,
                  mods: (modulesByCategory[cat] ?? []).filter(
                    (m) => m.id !== 'ai-assistant',
                  ),
                }))
                .filter((c) => c.mods.length > 0);
              const showSubLabels = catGroups.length > 1;

              if (collapsed) {
                return (
                  <div
                    key={group.id}
                    className="flex flex-col items-center gap-1 border-t pt-2 first:border-t-0 first:pt-0"
                    style={{ borderColor: 'var(--color-border-subtle)' }}
                  >
                    {items.map((mod) => (
                      <ModuleRow
                        key={mod.id}
                        mod={mod}
                        active={mod.id === activeModuleId}
                        collapsed
                        onSelect={onSelectModule}
                        onPin={togglePin}
                        pinned={pinnedModules.includes(mod.id)}
                        label={t(`modules.${mod.id}.title`, mod.title)}
                      />
                    ))}
                  </div>
                );
              }

              return (
                <div key={group.id}>
                  <GroupHeader
                    count={items.length}
                    open={open}
                    onToggle={() => toggleGroup(group.id)}
                    label={label}
                  />
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div
                        key="body"
                        initial={reduced ? false : { height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        style={{ overflow: 'hidden' }}
                      >
                        <div className="flex flex-col gap-0.5 pt-0.5">
                          {showSubLabels
                            ? catGroups.map(({ cat, mods }) => (
                                <div key={cat} className="flex flex-col gap-0.5">
                                  <div
                                    className="mt-1.5 flex items-center gap-1.5 px-2 pb-0.5 text-[11px] font-medium"
                                    style={{ color: 'var(--color-text-muted)' }}
                                  >
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: categoryColor(cat).fg }}
                                    />
                                    <span>{t(`nav.${cat}`, cat)}</span>
                                    <span className="text-[10px] tnum" style={{ color: 'var(--color-text-subtle)' }}>
                                      {mods.length}
                                    </span>
                                  </div>
                                  {mods.map((mod) => (
                                    <ModuleRow
                                      key={mod.id}
                                      mod={mod}
                                      active={mod.id === activeModuleId}
                                      collapsed={false}
                                      onSelect={onSelectModule}
                                      onPin={togglePin}
                                      pinned={pinnedModules.includes(mod.id)}
                                      label={t(`modules.${mod.id}.title`, mod.title)}
                                    />
                                  ))}
                                </div>
                              ))
                            : items.map((mod) => (
                                <ModuleRow
                                  key={mod.id}
                                  mod={mod}
                                  active={mod.id === activeModuleId}
                                  collapsed={false}
                                  onSelect={onSelectModule}
                                  onPin={togglePin}
                                  pinned={pinnedModules.includes(mod.id)}
                                  label={t(`modules.${mod.id}.title`, mod.title)}
                                />
                              ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick access — pinned + recent, hidden while filtering */}
        {!hasFilter && quickAccessModules.length > 0 && (
          <div className={collapsed ? 'mt-2' : 'mt-4'}>
            {!collapsed && (
              <div
                className="px-2 pb-1 text-[11px] font-semibold uppercase"
                style={{
                  color: 'var(--color-text-subtle)',
                  letterSpacing: 'var(--tracking-caps)',
                }}
              >
                {t('sidebar.quickAccess')}
              </div>
            )}
            <div
              className={
                collapsed
                  ? 'flex flex-col items-center gap-1 border-t pt-2'
                  : 'flex flex-col gap-0.5'
              }
              style={collapsed ? { borderColor: 'var(--color-border-subtle)' } : undefined}
            >
              {quickAccessModules.map((mod) => (
                <ModuleRow
                  key={`qa-${mod.id}`}
                  mod={mod}
                  active={mod.id === activeModuleId}
                  collapsed={collapsed}
                  onSelect={onSelectModule}
                  onPin={togglePin}
                  pinned={pinnedModules.includes(mod.id)}
                  label={t(`modules.${mod.id}.title`, mod.title)}
                />
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* ===== Footer: settings ===== */}
      <div
        className="shrink-0 border-t p-2"
        style={{ borderColor: 'var(--color-border-subtle)' }}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={() => openSettings('general')}
            aria-label={t('nav.settings')}
            title={t('nav.settings')}
            className="mx-auto flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] transition-colors hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Settings size={16} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openSettings('general')}
            className="flex h-[30px] w-full items-center gap-2 rounded-[var(--radius-md)] px-2 text-left text-[13px] transition-colors duration-150 hover:bg-[var(--color-hover)]"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <Settings size={16} className="shrink-0" />
            <span className="flex-1">{t('nav.settings')}</span>
          </button>
        )}
      </div>
    </motion.aside>
  );
}
