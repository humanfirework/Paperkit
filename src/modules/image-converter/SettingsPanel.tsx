import type { ReactNode } from 'react';
import { FolderOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { open } from '../../lib/dialog';
import { Slider } from '../../components/ui';
import {
  IMAGE_FORMATS,
  LOSSY_FORMATS,
  WATERMARK_POSITIONS,
  type ImageOptions,
  type RotateOption,
  type WatermarkOptions,
  type WatermarkPosition,
} from './types';

// src/modules/image-converter/SettingsPanel.tsx
// Controlled settings panel for the image converter. The parent owns the
// `ImageOptions` state and passes `{ value, onChange }`.

interface SettingsPanelProps {
  value: ImageOptions;
  onChange: (next: ImageOptions) => void;
  /** Total queued files (used to gate the crop button label). */
  fileCount?: number;
  /** How many files currently have a crop box set. */
  cropCount?: number;
  onOpenCrop?: () => void;
}

const ROTATE_OPTIONS: RotateOption[] = [0, 90, 180, 270];

const labelCls = 'text-[12px] font-medium';
const subCls = 'text-[11px]';
const inputCls =
  'w-full rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] outline-none focus:border-[var(--color-accent)]';

const sectionStyle = {
  borderColor: 'var(--color-border)',
} as const;

const SettingRow = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <span className={labelCls} style={{ color: 'var(--color-text)' }}>
      {label}
    </span>
    {children}
  </div>
);

export default function SettingsPanel({
  value,
  onChange,
  fileCount = 0,
  cropCount = 0,
  onOpenCrop,
}: SettingsPanelProps) {
  const { t } = useTranslation();
  const set = <K extends keyof ImageOptions>(k: K, v: ImageOptions[K]) =>
    onChange({ ...value, [k]: v });

  const pickOutputDir = async () => {
    try {
      const dir = await open({ directory: true, multiple: false });
      if (typeof dir === 'string' && dir.length > 0) set('outputDir', dir);
    } catch {
      // dialog plugin unavailable (e.g. browser dev) — ignore.
    }
  };

  const showQuality = LOSSY_FORMATS.has(value.format);

  // Watermark helpers — toggle on/off and patch nested fields.
  const wm = value.watermark;
  const setWatermark = (patch: Partial<WatermarkOptions>) => {
    if (!wm) return;
    set('watermark', { ...wm, ...patch });
  };
  const toggleWatermark = (enabled: boolean) => {
    if (enabled && !wm) {
      set('watermark', {
        text: '',
        position: 'bottom-right',
        opacity: 60,
      });
    } else if (!enabled) {
      set('watermark', null);
    }
  };

  // A 3x3-ish grid button for each watermark position, rendered as a tiny
  // preview square so the anchor is visually obvious.
  const positionButton = (pos: WatermarkPosition) => {
    const active = wm?.position === pos;
    return (
      <button
        key={pos}
        type="button"
        onClick={() => wm && setWatermark({ position: pos })}
        disabled={!wm}
        aria-label={pos}
        title={pos}
        className="relative flex h-9 items-center justify-center rounded-[var(--radius-sm)] border transition-colors duration-150 disabled:opacity-40"
        style={
          active
            ? {
                borderColor: 'var(--color-accent)',
                backgroundColor: 'var(--color-accent-soft)',
              }
            : {
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-2)',
              }
        }
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{
            backgroundColor: active
              ? 'var(--color-accent)'
              : 'var(--color-text-subtle)',
          }}
        />
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <h2
        className="text-[13px] font-semibold uppercase tracking-wide"
        style={{ color: 'var(--color-text-muted)' }}
      >
        {t('image.outputSettings')}
      </h2>

      {/* Format */}
      <SettingRow label={t('common.outputFormat')}>
        <select
          className={inputCls}
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
          }}
          value={value.format}
          onChange={(e) => set('format', e.target.value as ImageOptions['format'])}
        >
          {IMAGE_FORMATS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </SettingRow>

      {/* Quality (JPG/WebP only) */}
      {showQuality && (
        <Slider
          value={value.quality}
          min={1}
          max={100}
          step={1}
          onChange={(v) => set('quality', v)}
          label={t('common.quality')}
          format={(v) => `${v}`}
        />
      )}

      {/* Scale */}
      <div className="flex flex-col gap-2 rounded-[var(--radius-sm)] border p-2.5" style={sectionStyle}>
        <label className="flex items-center justify-between">
          <span className={labelCls} style={{ color: 'var(--color-text)' }}>
            {t('image.scale')}
          </span>
          <input
            type="checkbox"
            checked={value.scaleEnabled}
            onChange={(e) => set('scaleEnabled', e.target.checked)}
            style={{ accentColor: 'var(--color-accent)' }}
          />
        </label>
        {value.scaleEnabled && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                placeholder={t('image.widthPlaceholder')}
                value={value.width || ''}
                onChange={(e) => set('width', Math.max(0, Number(e.target.value)))}
                className={inputCls}
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
              />
              <span style={{ color: 'var(--color-text-subtle)' }}>×</span>
              <input
                type="number"
                min={0}
                placeholder={t('image.heightPlaceholder')}
                value={value.height || ''}
                onChange={(e) => set('height', Math.max(0, Number(e.target.value)))}
                className={inputCls}
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-surface-2)',
                  color: 'var(--color-text)',
                }}
              />
            </div>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={value.keepAspect}
                onChange={(e) => set('keepAspect', e.target.checked)}
                style={{ accentColor: 'var(--color-accent)' }}
              />
              <span className={subCls} style={{ color: 'var(--color-text-muted)' }}>
                {t('common.keepAspect')}
              </span>
            </label>
          </div>
        )}
      </div>

      {/* Rotate */}
      <SettingRow label={t('common.rotate')}>
        <div className="grid grid-cols-4 gap-1.5">
          {ROTATE_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => set('rotate', r)}
              className="rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] transition-colors duration-150"
              style={
                value.rotate === r
                  ? {
                      borderColor: 'var(--color-accent)',
                      backgroundColor: 'var(--color-accent-soft)',
                      color: 'var(--color-accent)',
                    }
                  : {
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text-muted)',
                    }
              }
            >
              {r}°
            </button>
          ))}
        </div>
      </SettingRow>

      {/* Flip */}
      <div className="flex flex-col gap-2">
        <label className="flex items-center justify-between">
          <span className={labelCls} style={{ color: 'var(--color-text)' }}>
            {t('common.flipH')}
          </span>
          <input
            type="checkbox"
            checked={value.flipH}
            onChange={(e) => set('flipH', e.target.checked)}
            style={{ accentColor: 'var(--color-accent)' }}
          />
        </label>
        <label className="flex items-center justify-between">
          <span className={labelCls} style={{ color: 'var(--color-text)' }}>
            {t('common.flipV')}
          </span>
          <input
            type="checkbox"
            checked={value.flipV}
            onChange={(e) => set('flipV', e.target.checked)}
            style={{ accentColor: 'var(--color-accent)' }}
          />
        </label>
      </div>

      {/* EXIF */}
      <SettingRow label={t('image.exif')}>
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { v: false, label: t('image.exifKeep') },
            { v: true, label: t('image.exifStrip') },
          ].map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => set('stripExif', opt.v)}
              className="rounded-[var(--radius-sm)] border px-2 py-1 text-[12px] transition-colors duration-150"
              style={
                value.stripExif === opt.v
                  ? {
                      borderColor: 'var(--color-accent)',
                      backgroundColor: 'var(--color-accent-soft)',
                      color: 'var(--color-accent)',
                    }
                  : {
                      borderColor: 'var(--color-border)',
                      backgroundColor: 'var(--color-surface-2)',
                      color: 'var(--color-text-muted)',
                    }
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className={subCls} style={{ color: 'var(--color-text-subtle)' }}>
          {t('image.exifNote')}
        </p>
      </SettingRow>

      {/* Watermark */}
      <div
        className="flex flex-col gap-2 rounded-[var(--radius-sm)] border p-2.5"
        style={sectionStyle}
      >
        <label className="flex items-center justify-between">
          <span className={labelCls} style={{ color: 'var(--color-text)' }}>
            {t('common.watermark')}
          </span>
          <input
            type="checkbox"
            checked={wm !== null}
            onChange={(e) => toggleWatermark(e.target.checked)}
            style={{ accentColor: 'var(--color-accent)' }}
          />
        </label>
        {wm && (
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={wm.text}
              onChange={(e) => setWatermark({ text: e.target.value })}
              placeholder={t('common.watermarkText')}
              className={inputCls}
              style={{
                borderColor: 'var(--color-border)',
                backgroundColor: 'var(--color-surface-2)',
                color: 'var(--color-text)',
              }}
            />
            <div className="flex flex-col gap-1.5">
              <span className={subCls} style={{ color: 'var(--color-text-muted)' }}>
                {t('common.watermarkPosition')}
              </span>
              <div className="grid grid-cols-5 gap-1.5">
                {WATERMARK_POSITIONS.map(positionButton)}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Slider
                value={wm.opacity}
                min={0}
                max={100}
                step={1}
                onChange={(v) => setWatermark({ opacity: v })}
                label={t('common.watermarkOpacity')}
                format={(v) => `${v}`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Output dir */}
      <SettingRow label={t('common.outputDir')}>
        <button
          type="button"
          onClick={pickOutputDir}
          className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] transition-colors duration-150"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
          }}
        >
          <FolderOpen size={14} color="var(--color-text-muted)" />
          <span className="flex-1 truncate text-left">
            {value.outputDir || t('image.chooseDir')}
          </span>
        </button>
      </SettingRow>

      {/* Crop (optional, opens dialog) */}
      {onOpenCrop && (
        <button
          type="button"
          onClick={onOpenCrop}
          disabled={fileCount === 0}
          className="rounded-[var(--radius-sm)] border px-2 py-1.5 text-[12px] transition-colors duration-150 disabled:opacity-50"
          style={{
            borderColor: 'var(--color-border)',
            backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-text)',
          }}
        >
          {t('image.cropFirst')}
        </button>
      )}
      {cropCount > 0 && (
        <p className={subCls} style={{ color: 'var(--color-accent)' }}>
          {t('image.cropCount', { count: cropCount })}
        </p>
      )}
    </div>
  );
}
