// src/settings/index.ts
// Barrel exports for the Stage 4.2 settings center.

export { useSettings } from './useSettings';
export type {
  SettingsState,
  SettingsTab,
  Language,
  OverwriteStrategy,
} from './useSettings';

export { default as SettingsModal } from './SettingsModal';
export { default as GeneralSettingsSubview } from './GeneralSettingsSubview';
export { default as AppearanceSettingsSubview } from './AppearanceSettingsSubview';
export { default as ConversionSettingsSubview } from './ConversionSettingsSubview';
export { default as PathsSettingsSubview } from './PathsSettingsSubview';
export { default as AboutSettingsSubview } from './AboutSettingsSubview';
