import { useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/player/VolumeSlider.tsx
// Reusable volume slider built on <input type="range"> with custom CSS.
// The hover-revealed numeric badge mirrors folia's compact control style.

interface VolumeSliderProps {
  value: number;
  onChange: (v: number) => void;
  /** Optional width override (px). Default 80. */
  width?: number;
  /** Hide the leading icon. */
  compact?: boolean;
}

const VolumeSlider = ({
  value,
  onChange,
  width = 80,
  compact = false,
}: VolumeSliderProps) => {
  const { t } = useTranslation();
  const [hovering, setHovering] = useState(false);
  const pct = Math.round(value * 100);

  const Icon = value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2;

  return (
    <div
      className="group flex items-center gap-2"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      {!compact && (
        <Icon size={14} color="var(--color-text-muted)" className="shrink-0" />
      )}
      <div className="relative flex items-center" style={{ width }}>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="mf-volume-range"
          style={{
            // Fill the traversed portion with the accent colour.
            background: `linear-gradient(to right, var(--color-accent) ${pct}%, var(--color-border) ${pct}%)`,
          }}
          aria-label={t('player.volume')}
        />
        {hovering && (
          <span
            className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[10px] tabular-nums"
            style={{
              backgroundColor: 'var(--color-surface-raised)',
              color: 'var(--color-text)',
              boxShadow: 'var(--shadow-sm)',
              border: '1px solid var(--color-border)',
            }}
          >
            {pct}%
          </span>
        )}
      </div>
    </div>
  );
};

export default VolumeSlider;
