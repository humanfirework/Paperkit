import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';
import type { CropBox } from './types';

// src/modules/image-converter/CropDialog.tsx
// Canvas-based crop dialog: shows the image, lets the user drag/resize a crop
// rectangle, renders a live preview, and returns `box = [x, y, w, h]` in image
// pixel coordinates on confirm.

interface CropDialogProps {
  /** Absolute filesystem path to the source image. */
  path: string;
  onConfirm: (box: CropBox) => void;
  onCancel: () => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface DragState {
  mode: DragMode;
  /** Pointer position at drag start (display coords). */
  px: number;
  py: number;
  orig: Rect;
}

const MAX_DISPLAY_W = 640;
const MAX_DISPLAY_H = 420;
const MIN_RECT = 24;

const fitDisplay = (
  nw: number,
  nh: number,
): { w: number; h: number; scale: number } => {
  const scale = Math.min(MAX_DISPLAY_W / nw, MAX_DISPLAY_H / nh, 1);
  return { w: Math.round(nw * scale), h: Math.round(nh * scale), scale };
};

export default function CropDialog({ path, onConfirm, onCancel }: CropDialogProps) {
  const { t } = useTranslation();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const [drag, setDrag] = useState<DragState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const display = useMemo(
    () => (natural ? fitDisplay(natural.w, natural.h) : null),
    [natural],
  );

  const src = useMemo(() => convertFileSrc(path), [path]);

  // Initialise the crop rect once the image loads.
  const onImgLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!nw || !nh) {
      setLoadError(t('modules.image-converter.readSizeFailed'));
      return;
    }
    setNatural({ w: nw, h: nh });
    const d = fitDisplay(nw, nh);
    // Default crop: 80% centered.
    setRect({
      x: Math.round(d.w * 0.1),
      y: Math.round(d.h * 0.1),
      w: Math.round(d.w * 0.8),
      h: Math.round(d.h * 0.8),
    });
  }, [t]);

  const onImgError = useCallback(() => {
    setLoadError(t('modules.image-converter.loadFailed'));
  }, [t]);

  // Draw image + dimming outside the crop rect.
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !display) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = display.w;
    canvas.height = display.h;
    ctx.clearRect(0, 0, display.w, display.h);
    ctx.drawImage(img, 0, 0, display.w, display.h);
    // Dim everything, then punch a hole for the crop rect.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const r = rect;
    // Four strips around the rect.
    ctx.fillRect(0, 0, display.w, Math.max(0, r.y)); // top
    ctx.fillRect(0, r.y + r.h, display.w, display.h - (r.y + r.h)); // bottom
    ctx.fillRect(0, r.y, Math.max(0, r.x), r.h); // left
    ctx.fillRect(r.x + r.w, r.y, display.w - (r.x + r.w), r.h); // right
    // Crop border.
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  }, [rect, display]);

  // Live preview.
  useEffect(() => {
    const preview = previewRef.current;
    const img = imgRef.current;
    if (!preview || !img || !natural || !display) return;
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    const PW = 160;
    const PH = Math.max(1, Math.round((rect.h / Math.max(1, rect.w)) * PW));
    preview.width = PW;
    preview.height = PH;
    // Map display rect → source image pixels.
    const sx = (rect.x / display.w) * natural.w;
    const sy = (rect.y / display.h) * natural.h;
    const sw = (rect.w / display.w) * natural.w;
    const sh = (rect.h / display.h) * natural.h;
    ctx.clearRect(0, 0, PW, PH);
    try {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, PW, PH);
    } catch {
      // drawImage can throw on degenerate rects — ignore.
    }
  }, [rect, natural, display]);

  // Global pointer move/up while dragging.
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const container = containerRef.current;
      if (!container || !display) return;
      const bounds = container.getBoundingClientRect();
      const x = e.clientX - bounds.left;
      const y = e.clientY - bounds.top;
      const dx = x - drag.px;
      const dy = y - drag.py;
      const o = drag.orig;
      let next: Rect;
      switch (drag.mode) {
        case 'move':
          next = {
            ...o,
            x: Math.max(0, Math.min(display.w - o.w, o.x + dx)),
            y: Math.max(0, Math.min(display.h - o.h, o.y + dy)),
          };
          break;
        case 'nw': {
          const nx = Math.min(o.x + o.w - MIN_RECT, Math.max(0, o.x + dx));
          const ny = Math.min(o.y + o.h - MIN_RECT, Math.max(0, o.y + dy));
          next = { x: nx, y: ny, w: o.x + o.w - nx, h: o.y + o.h - ny };
          break;
        }
        case 'ne': {
          const ny = Math.min(o.y + o.h - MIN_RECT, Math.max(0, o.y + dy));
          const nw = Math.max(MIN_RECT, Math.min(display.w - o.x, o.w + dx));
          next = { x: o.x, y: ny, w: nw, h: o.y + o.h - ny };
          break;
        }
        case 'sw': {
          const nx = Math.min(o.x + o.w - MIN_RECT, Math.max(0, o.x + dx));
          const nh = Math.max(MIN_RECT, Math.min(display.h - o.y, o.h + dy));
          next = { x: nx, y: o.y, w: o.x + o.w - nx, h: nh };
          break;
        }
        case 'se': {
          const nw = Math.max(MIN_RECT, Math.min(display.w - o.x, o.w + dx));
          const nh = Math.max(MIN_RECT, Math.min(display.h - o.y, o.h + dy));
          next = { x: o.x, y: o.y, w: nw, h: nh };
          break;
        }
        default:
          next = o;
      }
      setRect(next);
    };
    const up = () => setDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag, display]);

  const startDrag = (mode: DragMode) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    setDrag({
      mode,
      px: e.clientX - bounds.left,
      py: e.clientY - bounds.top,
      orig: rect,
    });
  };

  const handleConfirm = () => {
    if (!natural || !display) return;
    const scale = natural.w / display.w;
    const box: CropBox = [
      Math.round(rect.x * scale),
      Math.round(rect.y * scale),
      Math.round(rect.w * scale),
      Math.round(rect.h * scale),
    ];
    onConfirm(box);
  };

  const handleStyle = (pos: 'nw' | 'ne' | 'sw' | 'se'): CSSProperties => {
    const base: CSSProperties = {
      position: 'absolute',
      width: 12,
      height: 12,
      backgroundColor: 'white',
      borderColor: 'var(--color-accent)',
      borderWidth: 1.5,
      borderStyle: 'solid',
      borderRadius: 2,
    };
    const offset = -6;
    const positions: Record<'nw' | 'ne' | 'sw' | 'se', CSSProperties> = {
      nw: { ...base, left: offset, top: offset, cursor: 'nwse-resize' },
      ne: { ...base, right: offset, top: offset, cursor: 'nesw-resize' },
      sw: { ...base, left: offset, bottom: offset, cursor: 'nesw-resize' },
      se: { ...base, right: offset, bottom: offset, cursor: 'nwse-resize' },
    };
    return positions[pos];
  };

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-center justify-center p-6"
        style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.div
          className="flex w-full max-w-3xl flex-col gap-4 rounded-[var(--radius-lg)] border p-5"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
          }}
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
        >
          <div className="flex items-center justify-between">
            <h3
              className="text-[15px] font-semibold"
              style={{ color: 'var(--color-text)' }}
            >
              {t('modules.image-converter.cropTitle')}
            </h3>
            <button
              type="button"
              onClick={onCancel}
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)]"
              style={{ color: 'var(--color-text-muted)' }}
            >
              <X size={16} />
            </button>
          </div>

          {/* Hidden source image — drawn onto the canvas. */}
          <img
            ref={imgRef}
            src={src}
            alt=""
            onLoad={onImgLoad}
            onError={onImgError}
            style={{ display: 'none' }}
          />

          {loadError ? (
            <p
              className="py-10 text-center text-[13px]"
              style={{ color: 'var(--color-error)' }}
            >
              {loadError}
            </p>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row">
              {/* Crop canvas */}
              <div
                ref={containerRef}
                className="relative shrink-0 select-none"
                style={{
                  width: display?.w ?? MAX_DISPLAY_W,
                  height: display?.h ?? MAX_DISPLAY_H,
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="block rounded-[var(--radius-md)]"
                  style={{ width: '100%', height: '100%' }}
                />
                {display && (
                  <div
                    onPointerDown={startDrag('move')}
                    style={{
                      position: 'absolute',
                      left: rect.x,
                      top: rect.y,
                      width: rect.w,
                      height: rect.h,
                      cursor: 'move',
                      touchAction: 'none',
                    }}
                  >
                    <div style={handleStyle('nw')} onPointerDown={startDrag('nw')} />
                    <div style={handleStyle('ne')} onPointerDown={startDrag('ne')} />
                    <div style={handleStyle('sw')} onPointerDown={startDrag('sw')} />
                    <div style={handleStyle('se')} onPointerDown={startDrag('se')} />
                  </div>
                )}
              </div>

              {/* Preview + info */}
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  {t('modules.image-converter.livePreview')}
                </span>
                <div
                  className="flex items-center justify-center rounded-[var(--radius-md)] border p-2"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: 'var(--color-surface-2)',
                    minHeight: 120,
                  }}
                >
                  <canvas
                    ref={previewRef}
                    className="max-h-[160px] rounded-[var(--radius-sm)]"
                  />
                </div>
                <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {natural
                    ? t('modules.image-converter.sizeInfo', {
                        origW: natural.w,
                        origH: natural.h,
                        cropW: Math.round((rect.w / (display?.w ?? 1)) * natural.w),
                        cropH: Math.round((rect.h / (display?.h ?? 1)) * natural.h),
                      })
                    : t('common.loading')}
                </p>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-[var(--radius-md)] border px-4 py-1.5 text-[13px]"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-text-muted)',
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!natural}
              className="flex items-center gap-1.5 rounded-[var(--radius-md)] px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--color-accent)' }}
            >
              <Check size={14} />
              {t('common.ok')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
