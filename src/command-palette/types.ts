import type { LucideIcon } from 'lucide-react';

// src/command-palette/types.ts
// Shared command palette contracts. The Launcher accepts a flat list of
// commands grouped by `CommandGroup`, plus optional secondary `actions` that
// surface via the Tab-key Action Panel (uTools / Raycast style).

export type CommandGroup =
  | 'module'
  | 'recent'
  | 'settings'
  | 'player'
  | 'action'
  | 'inline'
  | 'quicklink';

export interface CommandMatch {
  id: string;
  group: CommandGroup;
  label: string;
  /** Subtitle / path / hint shown right-aligned in muted grey. */
  hint?: string;
  /** Extra search terms (module tags, file formats, keywords) for fuzzy match. */
  keywords?: string[];
  icon?: LucideIcon;
  action: () => void | Promise<void>;
  /**
   * Optional secondary actions shown when the user presses Tab on a selected
   * item. Each action runs in place of the primary `action`. Use this for
   * "Open in new window", "Add to favorites", "Reveal in folder", etc.
   */
  actions?: CommandSecondaryAction[];
}

export interface CommandSecondaryAction {
  id: string;
  label: string;
  hint?: string;
  icon?: LucideIcon;
  action: () => void | Promise<void>;
}
