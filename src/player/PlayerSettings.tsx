// src/player/PlayerSettings.tsx
// Phase 5 — Settings panel rendered inside a Modal (opened from the PlayerPanel
// gear icon). Wires every persisted preference in usePlayerSettings to a
// control: visualizer mode (SegmentedControl), immersive mode + lyric toggles
// (custom Toggle), lyric font size (Slider), and the optional AI theme config
// (enabled toggle + provider SegmentedControl + apiKey PasswordInput + model
// Input). The Modal supplies the title + scroll container, so this component
// only renders the section bodies using the project's glass / CSS-variable
// styling conventions and 8pt spacing.

import { useMemo, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Input, PasswordInput, SegmentedControl, Slider } from '../components/ui';
import { spring } from '../lib/motion';
import { useReducedMotion } from '../lib/useReducedMotion';
import { usePlayerSettings } from './usePlayerSettings';
import type { VisualizerMode } from './types';

// ---------------------------------------------------------------------------
// Toggle — iOS-style switch row (label left, switch right, subtle divider)
// ---------------------------------------------------------------------------

interface ToggleProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}

const Toggle = ({ label, hint, checked, onChange, disabled }: ToggleProps) => {
  const reduced = useReducedMotion();
  return (
    <div
      className="flex items-center justify-between py-2"
      style={{ borderBottom: '1px solid var(--color-border)' }}
    >
      <div className="min-w-0 pr-3">
        <div className="text-[13px]" style={{ color: 'var(--color-text)' }}>
          {label}
        </div>
        {hint && (
          <div className="mt-0.5 text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {hint}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative shrink-0 transition-colors disabled:opacity-40"
        style={{
          width: 40,
          height: 22,
          borderRadius: 11,
          backgroundColor: checked
            ? 'var(--color-accent)'
            : 'var(--color-surface-2)',
          border: '1px solid var(--color-border)',
        }}
      >
        <motion.span
          animate={reduced ? { x: checked ? 18 : 2 } : { x: checked ? 18 : 2 }}
          transition={reduced ? { duration: 0 } : spring}
          style={{
            position: 'absolute',
            top: 2,
            left: 0,
            width: 16,
            height: 16,
            borderRadius: '50%',
            backgroundColor: checked ? '#fff' : 'var(--color-text-muted)',
          }}
        />
      </button>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------

const SectionHeader = ({ children }: { children: ReactNode }) => (
  <h3
    className="mb-2 text-[11px] uppercase tracking-wider"
    style={{ color: 'var(--color-text-subtle)' }}
  >
    {children}
  </h3>
);

// ---------------------------------------------------------------------------
// PlayerSettings
// ---------------------------------------------------------------------------

const PlayerSettings = () => {
  const { t } = useTranslation();

  const visualizerMode = usePlayerSettings((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerSettings((s) => s.setVisualizerMode);
  const immersiveMode = usePlayerSettings((s) => s.immersiveMode);
  const setImmersiveMode = usePlayerSettings((s) => s.setImmersiveMode);
  const showTranslation = usePlayerSettings((s) => s.showTranslation);
  const setShowTranslation = usePlayerSettings((s) => s.setShowTranslation);
  const wordHighlight = usePlayerSettings((s) => s.wordHighlight);
  const setWordHighlight = usePlayerSettings((s) => s.setWordHighlight);
  const lyricFontSize = usePlayerSettings((s) => s.lyricFontSize);
  const setLyricFontSize = usePlayerSettings((s) => s.setLyricFontSize);
  const aiTheme = usePlayerSettings((s) => s.aiTheme);
  const setAiTheme = usePlayerSettings((s) => s.setAiTheme);

  // Visualizer mode options — labels resolved via i18n keys
  // (player.visualizerClassic/Cadenza/Fume/Monet).
  const vizOptions = useMemo(
    () => [
      { value: 'classic' as VisualizerMode, label: t('player.visualizerClassic') },
      { value: 'cadenza' as VisualizerMode, label: t('player.visualizerCadenza') },
      { value: 'fume' as VisualizerMode, label: t('player.visualizerFume') },
      { value: 'monet' as VisualizerMode, label: t('player.visualizerMonet') },
    ],
    [t],
  );

  const providerOptions = useMemo(
    () => [
      { value: 'gemini' as const, label: 'Gemini' },
      { value: 'openai' as const, label: 'OpenAI' },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-5">
      {/* ===== Visualizer mode ===== */}
      <section>
        <SectionHeader>{t('player.visualizer')}</SectionHeader>
        <SegmentedControl
          options={vizOptions}
          value={visualizerMode}
          onChange={setVisualizerMode}
          group="settings-visualizer"
          fullWidth
        />
      </section>

      {/* ===== Immersive + Lyrics ===== */}
      <section>
        <SectionHeader>{t('player.lyrics')}</SectionHeader>
        <Toggle
          label={t('player.immersiveMode')}
          checked={immersiveMode}
          onChange={setImmersiveMode}
        />
        <Toggle
          label={t('player.showTranslation')}
          checked={showTranslation}
          onChange={setShowTranslation}
        />
        <Toggle
          label={t('player.wordHighlight')}
          checked={wordHighlight}
          onChange={setWordHighlight}
        />
        <div className="py-3">
          <Slider
            label={t('player.lyricFontSize')}
            min={12}
            max={24}
            step={1}
            value={lyricFontSize}
            onChange={setLyricFontSize}
            format={(v) => `${v}px`}
          />
        </div>
      </section>

      {/* ===== AI Theme ===== */}
      <section>
        <SectionHeader>{t('player.aiTheme')}</SectionHeader>
        <Toggle
          label={t('player.aiEnabled')}
          checked={aiTheme.enabled}
          onChange={(v) => setAiTheme({ enabled: v })}
        />
        <div
          className="flex flex-col gap-3 py-3"
          style={{ opacity: aiTheme.enabled ? 1 : 0.5, pointerEvents: aiTheme.enabled ? 'auto' : 'none' }}
        >
          <div>
            <div
              className="mb-1.5 text-[11px]"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {t('player.aiProvider')}
            </div>
            <SegmentedControl
              options={providerOptions}
              value={aiTheme.provider}
              onChange={(v) => setAiTheme({ provider: v })}
              group="settings-ai-provider"
            />
          </div>
          <div>
            <div
              className="mb-1.5 text-[11px]"
              style={{ color: 'var(--color-text-muted)' }}
            >
              {t('player.aiApiKey')}
            </div>
            <PasswordInput
              value={aiTheme.apiKey}
              onChange={(v) => setAiTheme({ apiKey: v })}
              placeholder={t('player.aiApiKey')}
            />
          </div>
          <div>
            <Input
              label={t('player.aiModel')}
              value={aiTheme.model}
              onChange={(v) => setAiTheme({ model: v })}
              placeholder="gpt-4o-mini"
            />
          </div>
          <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('player.aiHelp')}
          </p>
        </div>
      </section>
    </div>
  );
};

export default PlayerSettings;
