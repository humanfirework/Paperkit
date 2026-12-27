import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Camera,
  Crop,
  Download,
  Pencil,
  Redo2,
  ScanLine,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { saveBlob } from '../../lib/saveBlob';
import {
  clampRect,
  isUsableSelection,
  normalizeRect,
  type Rect,
} from './shotUtils';

// src/modules/screenshot/ScreenshotPage.tsx
// Screen capture + region select + annotation, all in the webview.
// Capture uses getDisplayMedia; the browser/desktop picker chooses a screen,
// window or tab. Annotation (rect / arrow / pen / mosaic) is drawn on a
// canvas, then copied to the clipboard or saved as PNG.

type Tool = 'rect' | 'arrow' | 'pen' | 'mosaic';

type Shape =
  | { kind: 'rect'; color: string; width: number; rect: Rect }
  | { kind: 'arrow'; color: string; width: number; from: [number, number]; to: [number, number] }
  | { kind: 'pen'; color: string; width: number; points: [number, number][] }
  | { kind: 'mosaic'; rect: Rect };

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6'];
const STROKES = [2, 4, 6];

const drawArrow = (
  ctx: CanvasRenderingContext2D,
  from: [number, number],
  to: [number, number],
  width: number,
) => {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(10, width * 4);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 7), y2 - head * Math.sin(angle - Math.PI / 7));
  ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 7), y2 - head * Math.sin(angle + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
};

export default function ScreenshotPage() {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);

  const [mode, setMode] = useState<'idle' | 'select' | 'annotate'>('idle');
  const [shotUrl, setShotUrl] = useState('');
  const [crop, setCrop] = useState<Rect | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [tempShape, setTempShape] = useState<Shape | null>(null);
  const [tool, setTool] = useState<Tool>('rect');
  const [color, setColor] = useState(COLORS[0]);
  const [stroke, setStroke] = useState(4);
  const [sel, setSel] = useState<Rect | null>(null);
  const dragStart = useRef<[number, number] | null>(null);

  // ===== Capture =====
  const start = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error(t('shot.unsupported'));
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => window.requestAnimationFrame(r));

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      baseRef.current = canvas;

      video.pause();
      stream.getTracks().forEach((tr) => tr.stop());

      setShotUrl(canvas.toDataURL('image/png'));
      setSel(null);
      setShapes([]);
      setTempShape(null);
      setCrop(null);
      setMode('select');
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      toast.error(t('shot.captureFailed', { error: detail }), 7000);
    }
  };

  // ===== Selection overlay =====
  const selectionPoint = (e: ReactPointerEvent<Element>): [number, number] | null => {
    const img = imgRef.current;
    if (!img) return null;
    const r = img.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
    const y = Math.max(0, Math.min(r.height, e.clientY - r.top));
    return [x, y];
  };

  const onSelectDown = (e: ReactPointerEvent<Element>) => {
    const p = selectionPoint(e);
    if (!p) return;
    dragStart.current = p;
    setSel({ x: p[0], y: p[1], w: 0, h: 0 });
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };

  const onSelectMove = (e: ReactPointerEvent<Element>) => {
    if (!dragStart.current) return;
    const p = selectionPoint(e);
    if (!p) return;
    const rect = normalizeRect(dragStart.current[0], dragStart.current[1], p[0], p[1]);
    setSel(rect);
  };

  const onSelectUp = () => {
    if (!dragStart.current || !sel) {
      dragStart.current = null;
      return;
    }
    dragStart.current = null;
    const img = imgRef.current;
    const base = baseRef.current;
    if (!img || !base) return;
    const scale = base.width / img.getBoundingClientRect().width;
    const rect = clampRect(
      {
        x: Math.round(sel.x * scale),
        y: Math.round(sel.y * scale),
        w: Math.round(sel.w * scale),
        h: Math.round(sel.h * scale),
      },
      base.width,
      base.height,
    );
    if (!isUsableSelection(rect)) {
      setSel(null);
      return;
    }
    setCrop(rect);
    setShapes([]);
    setMode('annotate');
  };

  // ===== Annotation canvas =====
  const redraw = useCallback(() => {
    const canvas = stageRef.current;
    const base = baseRef.current;
    if (!canvas || !base || !crop) return;
    canvas.width = crop.w;
    canvas.height = crop.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(base, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);

    const all = tempShape ? [...shapes, tempShape] : shapes;
    for (const shape of all) {
      if (shape.kind === 'mosaic') {
        const { x, y, w, h } = shape.rect;
        if (w < 2 || h < 2) continue;
        const small = document.createElement('canvas');
        small.width = Math.max(1, Math.floor(w / 12));
        small.height = Math.max(1, Math.floor(h / 12));
        const sctx = small.getContext('2d');
        if (!sctx) continue;
        sctx.drawImage(canvas, x, y, w, h, 0, 0, small.width, small.height);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
        ctx.restore();
        continue;
      }
      ctx.strokeStyle = shape.kind === 'rect' || shape.kind === 'arrow' || shape.kind === 'pen' ? shape.color : '#000';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = shape.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (shape.kind === 'rect') {
        ctx.strokeRect(shape.rect.x, shape.rect.y, shape.rect.w, shape.rect.h);
      } else if (shape.kind === 'arrow') {
        drawArrow(ctx, shape.from, shape.to, shape.width);
      } else if (shape.kind === 'pen') {
        ctx.beginPath();
        shape.points.forEach(([px, py], i) =>
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py),
        );
        ctx.stroke();
      }
    }
  }, [crop, shapes, tempShape]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  const stagePoint = (e: ReactPointerEvent<Element>): [number, number] | null => {
    const canvas = stageRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * canvas.width,
      ((e.clientY - r.top) / r.height) * canvas.height,
    ];
  };

  const onStageDown = (e: ReactPointerEvent<Element>) => {
    const p = stagePoint(e);
    if (!p) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragStart.current = p;
    if (tool === 'rect' || tool === 'mosaic') {
      setTempShape(
        tool === 'rect'
          ? { kind: 'rect', color, width: stroke, rect: { x: p[0], y: p[1], w: 0, h: 0 } }
          : { kind: 'mosaic', rect: { x: p[0], y: p[1], w: 0, h: 0 } },
      );
    } else if (tool === 'arrow') {
      setTempShape({ kind: 'arrow', color, width: stroke, from: p, to: p });
    } else {
      setTempShape({ kind: 'pen', color, width: stroke, points: [p] });
    }
  };

  const onStageMove = (e: ReactPointerEvent<Element>) => {
    if (!dragStart.current || !tempShape) return;
    const p = stagePoint(e);
    if (!p) return;
    if (tempShape.kind === 'rect' || tempShape.kind === 'mosaic') {
      setTempShape({
        ...tempShape,
        rect: normalizeRect(dragStart.current[0], dragStart.current[1], p[0], p[1]),
      });
    } else if (tempShape.kind === 'arrow') {
      setTempShape({ ...tempShape, to: p });
    } else if (tempShape.kind === 'pen') {
      setTempShape({ ...tempShape, points: [...tempShape.points, p] });
    }
  };

  const onStageUp = () => {
    if (tempShape) setShapes((prev) => [...prev, tempShape]);
    setTempShape(null);
    dragStart.current = null;
  };

  const reset = () => {
    setShapes([]);
    setTempShape(null);
  };

  const copy = () => {
    const canvas = stageRef.current;
    if (!canvas) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob }),
        ]);
        toast.success(t('shot.copied'));
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        toast.error(t('shot.copyFailed', { error: detail }), 6000);
      }
    }, 'image/png');
  };

  const save = () => {
    const canvas = stageRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) void saveBlob(blob, `screenshot-${Date.now()}.png`);
    }, 'image/png');
  };

  const close = () => {
    setMode('idle');
    setShotUrl('');
    setCrop(null);
    setShapes([]);
    setTempShape(null);
    setSel(null);
    baseRef.current = null;
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-[980px] flex-col px-8 py-8">
      <header className="mb-6 flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--color-accent-soft)' }}
        >
          <Camera size={20} color="var(--color-accent)" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] font-semibold" style={{ color: 'var(--color-text)' }}>
            {t('modules.screenshot.title', '截图')}
          </h1>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
            {t('shot.subtitle')}
          </p>
        </div>
      </header>

      {mode === 'idle' ? (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-4 rounded-[var(--radius-xl)] border border-dashed px-8 py-16 text-center"
          style={{
            borderColor: 'var(--color-border-strong)',
            backgroundColor: 'var(--color-surface)',
          }}
        >
          <span
            className="flex h-14 w-14 items-center justify-center rounded-full"
            style={{ backgroundColor: 'var(--color-surface-2)' }}
          >
            <ScanLine size={24} style={{ color: 'var(--color-accent)' }} />
          </span>
          <div>
            <div className="text-[15px] font-semibold" style={{ color: 'var(--color-text)' }}>
              {t('shot.emptyTitle')}
            </div>
            <p className="mx-auto mt-1 max-w-[460px] text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              {t('shot.emptyHint')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void start()}
            className="flex h-9 items-center gap-2 rounded-[var(--radius-md)] px-4 text-[13px] font-medium"
            style={{
              backgroundColor: 'var(--color-accent)',
              color: 'var(--color-accent-contrast)',
            }}
          >
            <Crop size={15} />
            {t('shot.start')}
          </button>
          <p className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
            {t('shot.permissionHint')}
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Toolbar */}
          <div
            className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-lg)] border p-2"
            style={{
              borderColor: 'var(--color-border-subtle)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {(
              [
                ['rect', Square, t('shot.toolRect')],
                ['arrow', ArrowUpRight, t('shot.toolArrow')],
                ['pen', Pencil, t('shot.toolPen')],
                ['mosaic', ScanLine, t('shot.toolMosaic')],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                title={label}
                className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px]"
                style={{
                  backgroundColor:
                    tool === id ? 'var(--color-accent-soft)' : 'transparent',
                  color:
                    tool === id ? 'var(--color-accent)' : 'var(--color-text-muted)',
                }}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
            <span className="mx-1 h-5 w-px" style={{ backgroundColor: 'var(--color-border-subtle)' }} />
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={c}
                className="h-5 w-5 rounded-full"
                style={{
                  backgroundColor: c,
                  boxShadow:
                    color === c
                      ? '0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-accent)'
                      : undefined,
                }}
              />
            ))}
            <span className="mx-1 h-5 w-px" style={{ backgroundColor: 'var(--color-border-subtle)' }} />
            {STROKES.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setStroke(w)}
                className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)]"
                style={{
                  backgroundColor:
                    stroke === w ? 'var(--color-surface-2)' : 'transparent',
                }}
                aria-label={`${w}px`}
              >
                <span
                  className="rounded-full"
                  style={{ width: w + 2, height: w + 2, backgroundColor: 'var(--color-text)' }}
                />
              </button>
            ))}
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShapes((prev) => prev.slice(0, -1))}
                disabled={shapes.length === 0}
                title={t('shot.undo')}
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] hover:bg-[var(--color-hover)] disabled:opacity-40"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                onClick={reset}
                disabled={shapes.length === 0}
                title={t('shot.reset')}
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] hover:bg-[var(--color-hover)] disabled:opacity-40"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <Redo2 size={14} />
              </button>
              <button
                type="button"
                onClick={close}
                className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] hover:bg-[var(--color-hover)]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                <X size={14} />
                {t('shot.cancel')}
              </button>
              <button
                type="button"
                onClick={copy}
                className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 text-[12px] hover:bg-[var(--color-hover)]"
                style={{
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                {t('shot.copy')}
              </button>
              <button
                type="button"
                onClick={save}
                className="flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] px-3 text-[12px] font-medium"
                style={{
                  backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-accent-contrast)',
                }}
              >
                <Download size={14} />
                {t('shot.download')}
              </button>
            </div>
          </div>

          {/* Canvas */}
          <div
            className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-[var(--radius-lg)] border p-3"
            style={{
              borderColor: 'var(--color-border-subtle)',
              backgroundColor: 'var(--color-surface-sunken)',
            }}
          >
            <canvas
              ref={stageRef}
              onPointerDown={onStageDown}
              onPointerMove={onStageMove}
              onPointerUp={onStageUp}
              className="max-h-full max-w-full cursor-crosshair"
              style={{ touchAction: 'none', boxShadow: 'var(--shadow-md)' }}
            />
          </div>
        </div>
      )}

      {/* ===== Region selection overlay ===== */}
      {mode === 'select' && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80"
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
          }}
          tabIndex={0}
          ref={(el) => el?.focus()}
        >
          <div
            className="relative h-full w-full cursor-crosshair"
            onPointerDown={onSelectDown}
            onPointerMove={onSelectMove}
            onPointerUp={onSelectUp}
          >
            <img
              ref={imgRef}
              src={shotUrl}
              alt=""
              draggable={false}
              className="pointer-events-none absolute inset-0 m-auto max-h-full max-w-full select-none"
            />
            {sel && (
              <div
                className="pointer-events-none absolute border-2 border-white"
                style={{
                  left: `calc(50% + ${sel.x - (imgRef.current?.getBoundingClientRect().width ?? 0) / 2}px)`,
                  top: `calc(50% + ${sel.y - (imgRef.current?.getBoundingClientRect().height ?? 0) / 2}px)`,
                  width: sel.w,
                  height: sel.h,
                  boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)',
                }}
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 top-6 text-center text-[12px] text-white/80">
              {t('shot.dragHint')}
            </div>
            <button
              type="button"
              onClick={close}
              className="absolute right-6 top-6 rounded px-2 py-1 text-[12px] text-white/80 hover:bg-white/10"
            >
              Esc
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
