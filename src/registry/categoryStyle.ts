// src/registry/categoryStyle.ts
// Category styling + navigation taxonomy shared by Sidebar, Home and graph.
//
// Two-level taxonomy designed for "find any tool in 2 seconds":
//   1. Super-groups (7 visual groups in the sidebar / Home sections).
//   2. ModuleCategory sub-categories (12 focused buckets of 1–5 tools each).
// Every module category belongs to exactly ONE super-group (except `player`,
// which is the built-in mini player surface rather than a sidebar module).

import {
  Braces,
  Calculator,
  Code2,
  FileText,
  Film,
  FolderArchive,
  Home,
  Rocket,
  Sparkles,
  Type,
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

export type GroupId =
  | 'media'
  | 'documents'
  | 'dev'
  | 'texts'
  | 'calculations'
  | 'tools'
  | 'launcher';

/** Per-category colour tokens (card icon wash + graph nodes). */
export const CATEGORY_COLOR: Record<ModuleCategory, CategoryColor> = {
  launcher: { fg: 'var(--cat-launcher-fg)', soft: 'var(--cat-launcher-soft)' },
  image: { fg: 'var(--cat-image-fg)', soft: 'var(--cat-image-soft)' },
  video: { fg: 'var(--cat-video-fg)', soft: 'var(--cat-video-soft)' },
  audio: { fg: 'var(--cat-audio-fg)', soft: 'var(--cat-audio-soft)' },
  pdf: { fg: 'var(--cat-pdf-fg)', soft: 'var(--cat-pdf-soft)' },
  document: { fg: 'var(--cat-document-fg)', soft: 'var(--cat-document-soft)' },
  archive: { fg: 'var(--cat-archive-fg)', soft: 'var(--cat-archive-soft)' },
  player: { fg: 'var(--cat-player-fg)', soft: 'var(--cat-player-soft)' },
  utility: { fg: 'var(--cat-utility-fg)', soft: 'var(--cat-utility-soft)' },
  encode: { fg: 'var(--cat-encode-fg)', soft: 'var(--cat-encode-soft)' },
  developer: { fg: 'var(--cat-developer-fg)', soft: 'var(--cat-developer-soft)' },
  text: { fg: 'var(--cat-text-fg)', soft: 'var(--cat-text-soft)' },
  calc: { fg: 'var(--cat-calc-fg)', soft: 'var(--cat-calc-soft)' },
};

/** Group hues used for group accents. */
export const GROUP_COLOR: Record<GroupId, CategoryColor> = {
  media: { fg: 'var(--group-media-fg)', soft: 'var(--group-media-soft)' },
  documents: {
    fg: 'var(--group-documents-fg)',
    soft: 'var(--group-documents-soft)',
  },
  dev: { fg: 'var(--group-dev-fg)', soft: 'var(--group-dev-soft)' },
  texts: { fg: 'var(--group-texts-fg)', soft: 'var(--group-texts-soft)' },
  calculations: {
    fg: 'var(--group-calculations-fg)',
    soft: 'var(--group-calculations-soft)',
  },
  tools: { fg: 'var(--group-tools-fg)', soft: 'var(--group-tools-soft)' },
  launcher: {
    fg: 'var(--group-launcher-fg)',
    soft: 'var(--group-launcher-soft)',
  },
};

/** AI assistant accent (violet), kept separate from the groups. */
export const AI_COLOR: CategoryColor = {
  fg: 'var(--group-ai-fg)',
  soft: 'var(--group-ai-soft)',
};

export interface SuperGroup {
  /** Stable id for React keys + persisted expand state. */
  id: GroupId;
  /** i18n key resolved by the consumer. */
  labelKey: string;
  /** Fallback label when i18n is unavailable (dev / SSR). */
  fallbackLabel: string;
  icon: LucideIcon;
  /** Member categories — rendered with sub-headings when more than one. */
  categories: ModuleCategory[];
}

/**
 * Navigation order: core converters first, developer / text / calculator
 * tools in the middle, general utilities and workspace management at the end.
 */
export const SUPER_GROUPS: SuperGroup[] = [
  {
    id: 'media',
    labelKey: 'nav.media',
    fallbackLabel: '媒体处理',
    icon: Film,
    categories: ['image', 'video', 'audio'],
  },
  {
    id: 'documents',
    labelKey: 'nav.documents',
    fallbackLabel: '文档与 PDF',
    icon: FileText,
    categories: ['pdf', 'document'],
  },
  {
    id: 'dev',
    labelKey: 'nav.dev',
    fallbackLabel: '编码与开发',
    icon: Code2,
    categories: ['encode', 'developer'],
  },
  {
    id: 'texts',
    labelKey: 'nav.texts',
    fallbackLabel: '文本处理',
    icon: Type,
    categories: ['text'],
  },
  {
    id: 'calculations',
    labelKey: 'nav.calculations',
    fallbackLabel: '计算换算',
    icon: Calculator,
    categories: ['calc'],
  },
  {
    id: 'tools',
    labelKey: 'nav.tools',
    fallbackLabel: '实用工具',
    icon: Wrench,
    categories: ['utility', 'archive'],
  },
  {
    id: 'launcher',
    labelKey: 'nav.launcher',
    fallbackLabel: '工作台',
    icon: Rocket,
    categories: ['launcher'],
  },
];

// Re-export icon references so tree-shaking keeps lucide imports tidy if
// consumers inspect group icons directly.
export const GROUP_ICONS = { Braces, FolderArchive };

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

/** Per-category accent colour (used on module card icon chips). */
export const categoryColor = (cat: ModuleCategory): CategoryColor =>
  CATEGORY_COLOR[cat] ?? CATEGORY_COLOR.utility;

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