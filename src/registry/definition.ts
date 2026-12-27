import type { ComponentType, ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';

// src/registry/definition.ts
// Shared contract for discoverable modules. New converters drop an
// `entry.tsx` file into `src/modules/<name>/` and the registry picks them up
// automatically — no core edits required. Third-party plugins can register
// at runtime via `registerModule()`.
//
// Stage D extension: a module may now expose multiple sub-commands via
// `commands[]` (mirrors uTools `features[]` + Raycast `commands[]`). When
// present, the command palette expands them as separate entries instead of
// a single "open module" row. Lifecycle hooks (`onActivate` / `onDeactivate`
// / `onError`) are declared but not yet invoked by the navigation layer —
// wiring them in useNavigation.setActiveModule is a follow-up task that
// requires routing every activation through a single chokepoint.

export type ModuleCategory =
  | 'launcher'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'archive'
  | 'player'
  | 'utility'
  | 'encode'
  | 'developer'
  | 'text'
  | 'calc';

/**
 * Module kind drives UI presentation and the permission model:
 * - `converter` (default): file-in / file-out tools, listed in the sidebar
 * - `player`: media playback surface (mini bar + panel)
 * - `system`: built-in system tools (clipboard history, file search, etc.)
 * - `plugin`: user-installed third-party extension
 * - `action`: stateless one-shot action (no render surface)
 */
export type ModuleKind =
  | 'converter'
  | 'player'
  | 'system'
  | 'plugin'
  | 'action';

export interface ModuleMetadata {
  /** Semver-style version string, e.g. "1.0.0". */
  version?: string;
  /** Author or maintainer name. */
  author?: string;
  /** Long-form description shown in the plugin market / about page. */
  description?: string;
  /** Homepage / docs URL. */
  homepage?: string;
  /**
   * Permission tokens this module needs, e.g. `fs:read`, `shell:open`,
   * `http:fetch`. Built-in modules implicitly hold all permissions; plugins
   * must declare them and have the user approve at install time.
   */
  permissions?: string[];
  /** Free-form tags for search / categorisation. */
  tags?: string[];
  /** `true` for modules shipped with the app (default). `false` for plugins. */
  builtin?: boolean;
  /** `false` to keep a module registered but hidden from the UI. */
  enabled?: boolean;
}

export interface ConverterModuleSettings {
  // Module-specific settings panel props are defined by each module.
  [key: string]: unknown;
}

/**
 * A sub-command exposed by a module. Mirrors uTools `features[]` and Raycast
 * `commands[]`: a single module (e.g. "Image Converter") can expose several
 * commands ("Convert to PNG", "Compress", "Crop") that surface individually
 * in the command palette.
 *
 * The `action` runs in the launcher context — it typically activates the
 * module and pre-selects the relevant operation, but stateless commands
 * (e.g. "Flip clipboard image") can run without opening any UI.
 */
export interface ModuleCommand {
  /** Stable id unique within the module. Combined as `module:{modId}:{id}`. */
  id: string;
  /** Display label (or i18n key — `commandRegistry` resolves via i18n.t). */
  label: string;
  /** Optional subtitle / hint shown right-aligned in the palette. */
  hint?: string;
  /** Optional icon override; falls back to the module's icon. */
  icon?: LucideIcon;
  /** Free-form keywords boosting fuzzy match (pinyin / aliases). */
  keywords?: string[];
  /** Execute the command. May open the module UI or run inline. */
  action: () => void | Promise<void>;
}

/**
 * Lifecycle hooks invoked by the runtime as the module is activated /
 * deactivated. Currently declared but not yet wired — the navigation layer
 * needs a single chokepoint in `useNavigation.setActiveModule` to call
 * `onActivate(prev)` / `onDeactivate(next)` safely. Kept optional so existing
 * modules don't need changes.
 */
export interface ModuleLifecycle {
  /** Fired when the module becomes the active surface. `prevId` may be null. */
  onActivate?: (ctx: { prevId: string | null }) => void | Promise<void>;
  /** Fired when the module is being navigated away from. `nextId` may be null (Home). */
  onDeactivate?: (ctx: { nextId: string | null }) => void | Promise<void>;
  /** Fired when the module's render boundary throws. Default: log + Toast. */
  onError?: (err: unknown) => void;
}

export interface ConverterModule {
  id: string;
  category: ModuleCategory;
  /** Module kind — drives UI slot and permission model. Defaults to `converter`. */
  kind?: ModuleKind;
  /** Display name (Chinese fallback when no i18n key resolves). */
  title: string;
  /** i18n key, takes precedence over `title` when present. */
  titleKey?: string;
  icon: LucideIcon;
  /** Supported input/output formats (upper-case short codes). */
  formats: string[];
  description?: string;
  /** Authorship / version / permissions / tags. Consumed by the plugin market. */
  metadata?: ModuleMetadata;
  /**
   * Sub-commands surfaced individually in the command palette. When omitted,
   * the palette synthesises a single "open module" command. When present,
   * each entry becomes its own row (with the module's icon as fallback).
   */
  commands?: ModuleCommand[];
  /** Lifecycle hooks. Currently declared but not yet invoked by navigation. */
  lifecycle?: ModuleLifecycle;
  /** Main module page. */
  render: () => ReactElement;
  /** Optional per-module settings panel. */
  renderSettings?: () => ReactElement;
}

export interface ConverterModuleEntry {
  default: ConverterModule;
}

/**
 * Identity helper — mirrors folia's `defineVisualizer`. Lets each entry file
 * write `export default defineModule({ ... })` for clarity and future
 * validation hooks.
 */
export const defineModule = (entry: ConverterModule): ConverterModule => entry;

// Re-export for callers that want the React type under a familiar name.
export type ModuleComponent = ComponentType;
