// src/registry/categoryStyle.ts
// Colour + navigation helpers shared by the Sidebar, Home and the 3D graph.
//
// Two colour layers:
//   • GROUP_COLOR — four calm hues, one per super-group. Used by module
//     cards (icon wash) and group markers. This is the only colour the UI
//     shows, which keeps the interface from reading as a rainbow.
//   • CATEGORY_COLOR — eight hues used exclusively by the module graph,
//     where colour encodes data rather than decoration.
//
// Super-groups collapse the 8 ModuleCategory values into 4 navigation
// buckets. `ai-assistant` is special-cased: it is promoted to a permanent
// top-level sidebar item (SIDEBAR_FIXED) instead of living under a group.

import {
  Film,
  FileText,
  Home,
  Rocket,
  Sparkles,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleCategory } from './definition';

export interface CategoryColor {
  /** Foreground (icon stroke / text). */
  fg: string;
  /** Transparent wash for icon containers / active backgrounds. */
  soft: string;
}

export type GroupId = 'launcher' | 'media' | 'documents' | 'tools';

/** Per-category colour tokens — graph only. Reads tokens.css `--cat-*`. */
export const CATEGORY_COLOR: Record<ModuleCategory, CategoryColor> = {
  launcher: { fg: 'var(--cat-launcher-fg)', soft: 'var(--cat-launcher-soft)' },
  image: { fg: 'var(--cat-image-fg)', soft: 'var(--cat-image-soft)' },
  video: { fg: 'var(--cat-video-fg)', soft: 'var(--cat-video-soft)' },
  audio: { fg: 'var(--cat-audio-fg)', soft: 'var(--cat-audio-soft)' },
  document: { fg: 'var(--cat-document-fg)', soft: 'var(--cat-document-soft)' },
  archive: { fg: 'var(--cat-archive-fg)', soft: 'var(--cat-archive-soft)' },
  player: { fg: 'var(--cat-player-fg)', soft: 'var(--cat-player-soft)' },
  utility: { fg: 'var(--cat-utility-fg)', soft: 'var(--cat-utility-soft)' },
  developer: { fg: 'var(--cat-developer-fg)', soft: 'var(--cat-developer-soft)' },
  calc: { fg: 'var(--cat-calc-fg)', soft: 'var(--cat-calc-soft)' },
};

/** Four group hues used across the UI. */
export const GROUP_COLOR: Record<GroupId, CategoryColor> = {
  launcher: {
    fg: 'var(--group-launcher-fg)',
    soft: 'var(--group-launcher-soft)',
  },
  media: { fg: 'var(--group-media-fg)', soft: 'var(--group-media-soft)' },
  documents: {
    fg: 'var(--group-documents-fg)',
    soft: 'var(--group-documents-soft)',
  },
  tools: { fg: 'var(--group-tools-fg)', soft: 'var(--group-tools-soft)' },
};

/** AI assistant accent (violet), kept separate from the four groups. */
export const AI_COLOR: CategoryColor = {
  fg: 'var(--group-ai-fg)',
  soft: 'var(--group-ai-soft)',
};

export interface SuperGroup {
  /** Stable id for React keys + persisted collapse state. */
  id: GroupId;
  /** i18n key resolved by the consumer. */
  labelKey: string;
  /** Fallback label when i18n is unavailable (dev / SSR). */
  fallbackLabel: string;
  icon: LucideIcon;
  /** Member categories — rendered flat under the group header. */
  categories: ModuleCategory[];
}

/** The 4 visual groups. Order mirrors navigation priority. */
export const SUPER_GROUPS: SuperGroup[] = [
  {
    id: 'launcher',
    labelKey: 'nav.launcher',
    fallbackLabel: '启动器',
    icon: Rocket,
    categories: ['launcher'],
  },
  {
    id: 'media',
    labelKey: 'nav.media',
    fallbackLabel: '媒体',
    icon: Film,
    categories: ['image', 'video', 'audio'],
  },
  {
    id: 'documents',
    labelKey: 'nav.documents',
    fallbackLabel: '文档',
    icon: FileText,
    categories: ['document', 'archive'],
  },
  {
    id: 'tools',
    labelKey: 'nav.tools',
    fallbackLabel: '工具',
    icon: Wrench,
    categories: ['utility', 'developer', 'calc'],
  },
];

/** Fixed sidebar destinations that sit above the groups. */
export interface FixedItem {
  /** `home` is not a module id — the consumer treats it specially. */
  id: 'home' | 'ai-assistant';
  labelKey: string;
  fallbackLabel: string;
  icon: LucideIcon;
}

export const SIDEBAR_FIXED: FixedItem[] = [
  {
    id: 'home',
    labelKey: 'nav.home',
    fallbackLabel: '首页',
    icon: Home,
  },
  {
    id: 'ai-assistant',
    labelKey: 'nav.aiAssistant',
    fallbackLabel: 'AI 助手',
    icon: Sparkles,
  },
];

/** Explore the super-group a category belongs to. */
export const superGroupForCategory = (
  cat: ModuleCategory,
): SuperGroup | undefined =>
  SUPER_GROUPS.find((g) => g.categories.includes(cat));

/** Group hue for a category (falls back to Tools for unmapped values). */
export const groupColorForCategory = (cat: ModuleCategory): CategoryColor => {
  const group = superGroupForCategory(cat);
  return group ? GROUP_COLOR[group.id] : GROUP_COLOR.tools;
};

/** Group hue by group id. */
export const groupColorById = (id: GroupId): CategoryColor => GROUP_COLOR[id];

/** Count modules across a super-group's categories. */
export const countInSuperGroup = (
  group: SuperGroup,
  modulesByCategory: Record<ModuleCategory, unknown[]>,
): number =>
  group.categories.reduce(
    (sum, cat) => sum + (modulesByCategory[cat]?.length ?? 0),
    0,
  );
