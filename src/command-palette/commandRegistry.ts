import {
  Copy,
  FolderOpen,
  Languages,
  ListX,
  Moon,
  Palette,
  Pause,
  Play,
  PlayCircle,
  PanelRightOpen,
  Settings as SettingsIcon,
  SkipBack,
  SkipForward,
  Sun,
  ChevronUp,
} from 'lucide-react';
import { open as shellOpen } from '@tauri-apps/plugin-shell';
import i18n from '../i18n/config';
import { REGISTRY, getAllModuleCommands } from '../registry/registry';
import { useNavigation } from '../store/useNavigation';
import { useTheme } from '../theme/useTheme';
import { usePlayer } from '../player/usePlayer';
import { useSettings } from '../settings/useSettings';
import { useModulePrefs } from '../store/useModulePrefs';
import type { CommandMatch } from './types';

// src/command-palette/commandRegistry.ts
// Aggregates every command surface in the app: registry modules, recent
// files, settings, player transport, and one-shot actions. Each call to
// getAllCommands() returns a fresh array — action closures read live store
// state at execution time, so we never have to rebuild on store updates.
//
// Secondary actions (CommandMatch.actions) surface via the Launcher's Tab-key
// Action Panel. They mirror uTools / Raycast where a single result can have
// a primary run + a stack of less-common operations (copy path, reveal, etc).

const fileNameFromPath = (p: string): string => {
  const clean = p.replace(/\\/g, '/');
  const file = clean.split('/').pop() ?? p;
  return file;
};

const dirFromPath = (p: string): string => {
  const clean = p.replace(/\\/g, '/');
  const idx = clean.lastIndexOf('/');
  return idx > 0 ? clean.slice(0, idx) : '';
};

// Open a directory in the OS file manager via the Tauri shell plugin.
// NOTE: requires the `shell:allow-open` permission in the Tauri capabilities
// (src-tauri/capabilities). The shell plugin is already registered on the
// Rust side (tauri_plugin_shell::init in lib.rs). Outside Tauri (browser dev)
// the import rejects gracefully and we fall back to a console hint.
const openInFileManager = async (target: string): Promise<void> => {
  if (!target) return;
  try {
    await shellOpen(target);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[command] shell.open failed for', target, err);
  }
};

// Copy text to the OS clipboard. Uses the browser navigator.clipboard API,
// which the Tauri WebView exposes. When unavailable (insecure context), the
// call rejects gracefully and we log a warning.
const copyToClipboard = async (text: string): Promise<void> => {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[command] clipboard write failed:', err);
  }
};

export const getAllCommands = (): CommandMatch[] => {
  const commands: CommandMatch[] = [];

  // ----- Module commands (from REGISTRY.entries) -----
  // Modules with `commands[]` are expanded into one row per sub-command
  // (mirrors uTools `features[]` / Raycast `commands[]`). Modules without
  // `commands[]` fall back to a single synthetic "open module" row so they
  // still appear in the palette.
  //
  // We collect module ids that already contributed expanded commands so the
  // synthetic row is skipped for them — avoiding duplicate entries.
  const expandedModuleIds = new Set<string>();
  const disabledModules = useModulePrefs.getState().disabled;
  for (const { moduleId, command } of getAllModuleCommands()) {
    if (disabledModules.includes(moduleId)) continue;
    const mod = REGISTRY.byId[moduleId];
    if (!mod) continue;
    expandedModuleIds.add(moduleId);
    const Icon = command.icon ?? mod.icon;
    commands.push({
      id: `module:${moduleId}:${command.id}`,
      group: 'module',
      label: i18n.t(command.label, command.label),
      hint: command.hint ? i18n.t(command.hint, command.hint) : (mod.description ?? mod.formats.join(' · ')),
      keywords: [...(command.keywords ?? []), ...(mod.metadata?.tags ?? [])],
      icon: Icon,
      action: command.action,
      actions: [
        {
          id: `module:${moduleId}:${command.id}:open-module`,
          label: i18n.t('cmd.openModule'),
          icon: SettingsIcon,
          action: () => useNavigation.getState().setActiveModule(moduleId),
        },
        {
          id: `module:${moduleId}:${command.id}:toggle-theme`,
          label: i18n.t('cmd.toggleThemeQuick'),
          icon: useTheme.getState().mode === 'dark' ? Sun : Moon,
          action: () => useTheme.getState().toggleMode(),
        },
      ],
    });
  }
  // Synthetic "open module" row for modules without explicit commands[].
  for (const mod of REGISTRY.entries) {
    if (expandedModuleIds.has(mod.id)) continue;
    if (disabledModules.includes(mod.id)) continue;
    const Icon = mod.icon;
    commands.push({
      id: `module:${mod.id}`,
      group: 'module',
      label: i18n.t(`modules.${mod.id}.title`, mod.title),
      hint: i18n.t(
        `modules.${mod.id}.desc`,
        mod.description ?? mod.formats.join(' · '),
      ),
      keywords: [...(mod.metadata?.tags ?? []), ...mod.formats],
      icon: Icon,
      action: () => useNavigation.getState().setActiveModule(mod.id),
      actions: [
        {
          id: `module:${mod.id}:open-settings`,
          label: i18n.t('cmd.openSettings'),
          icon: SettingsIcon,
          action: () => useSettings.getState().open('general'),
        },
        {
          id: `module:${mod.id}:toggle-theme`,
          label: i18n.t('cmd.toggleThemeQuick'),
          icon: useTheme.getState().mode === 'dark' ? Sun : Moon,
          action: () => useTheme.getState().toggleMode(),
        },
      ],
    });
  }

  // ----- Recent files (from useNavigation.recentFiles) -----
  // Opens the file's containing directory in the OS file manager. A true
  // "open file" action would route to the matching converter module by file
  // type — that cross-module routing is left for a later stage. For now we
  // land the user next to the file so they can act on it.
  const { recentFiles, clearRecent } = useNavigation.getState();
  for (const path of recentFiles) {
    commands.push({
      id: `recent:${path}`,
      group: 'recent',
      label: fileNameFromPath(path),
      hint: dirFromPath(path),
      icon: FolderOpen,
      action: () => {
        const dir = dirFromPath(path);
        if (dir) void openInFileManager(dir);
      },
      actions: [
        {
          id: `recent:${path}:copy`,
          label: i18n.t('cmd.copyPath'),
          icon: Copy,
          action: () => void copyToClipboard(path),
        },
        {
          id: `recent:${path}:reveal`,
          label: i18n.t('cmd.revealInFiles'),
          icon: FolderOpen,
          action: () => {
            const dir = dirFromPath(path);
            if (dir) void openInFileManager(dir);
          },
        },
      ],
    });
  }
  // Clear-recent action.
  if (recentFiles.length > 0) {
    commands.push({
      id: 'action:clear-recent',
      group: 'recent',
      label: i18n.t('cmd.clearRecent'),
      hint: i18n.t('cmd.items', { count: recentFiles.length }),
      icon: ListX,
      action: () => clearRecent(),
    });
  }

  // ----- Settings commands -----
  commands.push(
    {
      id: 'settings:open-general',
      group: 'settings',
      label: i18n.t('cmd.openSettingsGeneral'),
      hint: i18n.t('cmd.settingsHintGeneral'),
      icon: SettingsIcon,
      action: () => useSettings.getState().open('general'),
    },
    {
      id: 'settings:open-appearance',
      group: 'settings',
      label: i18n.t('cmd.openSettingsAppearance'),
      hint: i18n.t('cmd.settingsHintAppearance'),
      icon: Palette,
      action: () => useSettings.getState().open('appearance'),
    },
    {
      id: 'settings:open-conversion',
      group: 'settings',
      label: i18n.t('cmd.openSettingsConversion'),
      hint: i18n.t('cmd.settingsHintConversion'),
      icon: SettingsIcon,
      action: () => useSettings.getState().open('conversion'),
    },
    {
      id: 'settings:open-paths',
      group: 'settings',
      label: i18n.t('cmd.openSettingsPaths'),
      hint: i18n.t('cmd.settingsHintPaths'),
      icon: SettingsIcon,
      action: () => useSettings.getState().open('paths'),
    },
    {
      id: 'settings:open-about',
      group: 'settings',
      label: i18n.t('cmd.aboutApp'),
      hint: i18n.t('cmd.settingsHintAbout'),
      icon: SettingsIcon,
      action: () => useSettings.getState().open('about'),
    },
    {
      id: 'settings:toggle-theme',
      group: 'settings',
      label: i18n.t('cmd.toggleTheme'),
      hint: useTheme.getState().mode === 'dark' ? i18n.t('cmd.toggleToLight') : i18n.t('cmd.toggleToDark'),
      icon: useTheme.getState().mode === 'dark' ? Sun : Moon,
      action: () => useTheme.getState().toggleMode(),
    },
    {
      id: 'settings:toggle-language',
      group: 'settings',
      label: i18n.t('cmd.toggleLanguage'),
      hint: i18n.t('cmd.langHint'),
      icon: Languages,
      action: () => {
        // setLanguage also pushes into i18n.changeLanguage (see useSettings).
        const cur = useSettings.getState().language;
        useSettings.getState().setLanguage(cur === 'zh' ? 'en' : 'zh');
      },
    },
  );

  // ----- Player commands -----
  const player = usePlayer.getState();
  commands.push(
    {
      id: 'player:toggle-play',
      group: 'player',
      label: player.status === 'playing' ? i18n.t('cmd.pause') : i18n.t('cmd.play'),
      hint: i18n.t('playerPanel.spaceKey'),
      icon: player.status === 'playing' ? Pause : Play,
      action: () => usePlayer.getState().togglePlay(),
      actions: [
        {
          id: 'player:toggle-play:panel',
          label: i18n.t('cmd.togglePanel'),
          icon: PanelRightOpen,
          action: () => usePlayer.getState().togglePanel(),
        },
      ],
    },
    {
      id: 'player:next',
      group: 'player',
      label: i18n.t('cmd.next'),
      icon: SkipForward,
      action: () => usePlayer.getState().next(),
    },
    {
      id: 'player:prev',
      group: 'player',
      label: i18n.t('cmd.prev'),
      icon: SkipBack,
      action: () => usePlayer.getState().prev(),
    },
    {
      id: 'player:toggle-panel',
      group: 'player',
      label: player.isPanelOpen ? i18n.t('playerPanel.collapsePanelLabel') : i18n.t('playerPanel.expandPanel'),
      icon: ChevronUp,
      action: () => usePlayer.getState().togglePanel(),
    },
  );

  // ----- Action commands -----
  commands.push(
    {
      id: 'action:clear-playlist',
      group: 'action',
      label: i18n.t('cmd.clearPlaylist'),
      hint: i18n.t('cmd.items', { count: player.playlist.length }),
      icon: ListX,
      action: () => usePlayer.getState().clearPlaylist(),
    },
    {
      id: 'action:open-output-dir',
      group: 'action',
      label: i18n.t('cmd.openOutputDir'),
      hint: useSettings.getState().defaultOutputDir || i18n.t('cmd.defaultWord'),
      icon: FolderOpen,
      action: async () => {
        // Opens the configured default output directory in the OS file
        // manager via the Tauri shell plugin. Requires `shell:allow-open`
        // in the Tauri capabilities config.
        const dir = useSettings.getState().defaultOutputDir;
        if (dir) {
          await openInFileManager(dir);
        }
      },
    },
    {
      id: 'action:go-home',
      group: 'action',
      label: i18n.t('cmd.goHome'),
      icon: PlayCircle,
      action: () => useNavigation.getState().setActiveModule(null),
    },
  );

  return commands;
};
