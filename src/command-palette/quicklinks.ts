import {
  BookOpen,
  Globe,
  Github,
  Languages,
  Package,
  Search,
  type LucideIcon,
  Youtube,
} from 'lucide-react';
import type { CommandMatch } from './types';

// src/command-palette/quicklinks.ts
// Raycast-style Quicklinks: typed triggers that expand a `{query}` placeholder
// into a URL and open it in the system browser. Mirrors the "gh react hooks"
// → opens https://github.com/search?q=react%20hooks flow that uTools / Raycast
// users expect.
//
// Built-in Quicklinks cover the common search / docs targets. User-defined
// Quicklinks persist to localStorage (CRUD via the future Settings UI) so
// users can add private triggers like `wiki`, `jira`, `confluence`, etc.
//
// Detection is conservative: we only fire when the first whitespace-separated
// token exactly matches a Quicklink `trigger` (case-insensitive). This keeps
// Quicklinks from polluting the result list while the user is still typing a
// normal command.

export interface Quicklink {
  id: string;
  /** Display name shown in the palette, e.g. "GitHub Search". */
  label: string;
  /** Trigger keyword typed before the argument, e.g. "gh". */
  trigger: string;
  /** URL template with `{query}` placeholder. The placeholder is URL-encoded. */
  template: string;
  icon?: LucideIcon;
  /** `true` for shipped defaults; `false` for user-added. */
  builtin?: boolean;
}

const USER_KEY = 'nexus-quicklinks';

const BUILTIN_QUICKLINKS: Quicklink[] = [
  {
    id: 'gh',
    label: 'GitHub',
    trigger: 'gh',
    template: 'https://github.com/search?q={query}',
    icon: Github,
    builtin: true,
  },
  {
    id: 'g',
    label: 'Google',
    trigger: 'g',
    template: 'https://www.google.com/search?q={query}',
    icon: Globe,
    builtin: true,
  },
  {
    id: 'mdn',
    label: 'MDN Web Docs',
    trigger: 'mdn',
    template: 'https://developer.mozilla.org/search?q={query}',
    icon: BookOpen,
    builtin: true,
  },
  {
    id: 'npm',
    label: 'npm',
    trigger: 'npm',
    template: 'https://www.npmjs.com/search?q={query}',
    icon: Package,
    builtin: true,
  },
  {
    id: 'translate',
    label: 'DeepL',
    trigger: 'translate',
    template: 'https://www.deepl.com/translator#en/zh/{query}',
    icon: Languages,
    builtin: true,
  },
  {
    id: 'yt',
    label: 'YouTube',
    trigger: 'yt',
    template: 'https://www.youtube.com/results?search_query={query}',
    icon: Youtube,
    builtin: true,
  },
  {
    id: 'bd',
    label: '百度',
    trigger: 'bd',
    template: 'https://www.baidu.com/s?wd={query}',
    icon: Search,
    builtin: true,
  },
  {
    id: 'bing',
    label: 'Bing',
    trigger: 'bing',
    template: 'https://www.bing.com/search?q={query}',
    icon: Search,
    builtin: true,
  },
];

/** Load user-defined Quicklinks from localStorage. Never throws. */
const loadUserQuicklinks = (): Quicklink[] => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(USER_KEY) : null;
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (q): q is Quicklink =>
        q &&
        typeof q.id === 'string' &&
        typeof q.label === 'string' &&
        typeof q.trigger === 'string' &&
        typeof q.template === 'string',
    );
  } catch {
    return [];
  }
};

/** All active Quicklinks: built-in + user-defined. Built-ins come first. */
const getAllQuicklinks = (): Quicklink[] => {
  const user = loadUserQuicklinks();
  // Filter out user quicklinks that collide with a built-in trigger — built-ins win.
  const builtinTriggers = new Set(BUILTIN_QUICKLINKS.map((q) => q.trigger.toLowerCase()));
  const safe = user.filter((q) => !builtinTriggers.has(q.trigger.toLowerCase()));
  return [...BUILTIN_QUICKLINKS, ...safe];
};

/** Replace `{query}` in the template with the URL-encoded argument. */
const expandTemplate = (template: string, arg: string): string => {
  return template.replace(/\{query\}/g, encodeURIComponent(arg));
};

/** Open a URL via Tauri shell.open when available; fall back to window.open
 *  for browser sandbox / dev server contexts. Never throws. */
const openUrl = async (url: string): Promise<void> => {
  if (!url) return;
  try {
    const mod = await import('@tauri-apps/plugin-shell');
    if (mod && typeof mod.open === 'function') {
      await mod.open(url);
      return;
    }
  } catch {
    /* not running under Tauri — fall through */
  }
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[quicklinks] openUrl failed:', err);
  }
};

/**
 * Compute Quicklink matches for the current query. Returns an empty array
 * unless the first whitespace-separated token exactly matches a Quicklink
 * trigger (case-insensitive). Returned items are tagged `group: 'quicklink'`
 * so they surface above the registry list but below inline calculator/UUID.
 *
 * Examples:
 *   "gh react hooks"  → [{ label: "GitHub: react hooks", action: open URL }]
 *   "gh"               → [{ label: "GitHub …", hint: "Type: gh <query>" }]
 *   "g hello world"    → [{ label: "Google: hello world", ... }]
 */
export const getQuicklinkCommands = (query: string): CommandMatch[] => {
  const q = query.trim();
  if (!q) return [];

  // Split into trigger + arg. Multiple spaces are tolerated.
  const parts = q.split(/\s+/);
  const trigger = (parts[0] ?? '').toLowerCase();
  if (!trigger) return [];
  const arg = parts.slice(1).join(' ');

  const all = getAllQuicklinks();
  const matched = all.filter((ql) => ql.trigger.toLowerCase() === trigger);
  if (matched.length === 0) return [];

  return matched.map((ql) => {
    const displayLabel = arg ? `${ql.label}: ${arg}` : `${ql.label} …`;
    const hint = arg ? 'Open in browser' : `Usage: ${ql.trigger} <query>`;
    return {
      id: `quicklink:${ql.id}`,
      group: 'quicklink' as const,
      label: displayLabel,
      hint,
      icon: ql.icon,
      action: async () => {
        const url = expandTemplate(ql.template, arg);
        await openUrl(url);
      },
    };
  });
};

// ----- User Quicklink CRUD (consumed by the future Settings panel) -----

/** Persist a user-defined Quicklink. Replaces an existing entry with the same id. */
export const saveUserQuicklink = (ql: Quicklink): void => {
  if (!ql.id || !ql.trigger || !ql.template) return;
  const existing = loadUserQuicklinks();
  const idx = existing.findIndex((q) => q.id === ql.id);
  const next = { ...ql, builtin: false };
  if (idx >= 0) existing[idx] = next;
  else existing.push(next);
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(existing));
  } catch {
    /* storage may be unavailable */
  }
};

/** Remove a user-defined Quicklink by id. Built-ins cannot be removed. */
export const deleteUserQuicklink = (id: string): void => {
  const existing = loadUserQuicklinks();
  const filtered = existing.filter((q) => q.id !== id);
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(filtered));
  } catch {
    /* storage may be unavailable */
  }
};

/** List all active Quicklinks (built-in + user). For Settings UI display. */
export const listQuicklinks = (): Quicklink[] => getAllQuicklinks();
