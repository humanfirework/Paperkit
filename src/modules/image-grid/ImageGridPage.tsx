import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, LayoutGrid, UploadCloud, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, toast } from '../../components/ui';
import { saveBlob } from '../../lib/saveBlob';
import { ToolCard, ToolPage, fieldCls, fieldStyle, useLang } from '../_shared/ToolPage';

interface Tile {
  url: string;
  blob: Blob;
  name: string;
}

const fmt = (n: number): string => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);

export default function ImageGridPage() {
  const { t } = useTranslation();
  const L = useLang();
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [gap, setGap] = useState(0);
  const [srcUrl, setSrcUrl] = useState('');
  const [imgInfo, setImgInfo] = useState<{ w: number; h: number; name: string; size: number } | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [busy, setBusy] = useState(false);
  const [lightbox, setLightbox] = useState<Tile | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const tilesRef = useRef<Tile[]>([]);
  const srcUrlRef = useRef('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clearTiles = useCallback(() => {
    for (const t of tilesRef.current) URL.revokeObjectURL(t.url);
    tilesRef.current = [];
    setTiles([]);
  }, []);

  const buildTiles = useCallback(
    async (img: HTMLImageElement, r: number, c: number, g: number, baseName: string) => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (w < 1 || h < 1) return;
      const gapPx = Math.min(g, Math.floor(Math.min(w, h) / Math.max(r, c) / 3));
      const cellW = Math.max(1, Math.floor((w - gapPx * (c - 1)) / c));
      const cellH = Math.max(1, Math.floor((h - gapPx * (r - 1)) / r));
      clearTiles();
      setLightbox(null);
      setBusy(true);
      const next: Tile[] = [];
      try {
        for (let row = 0; row < r; row += 1) {
          for (let col = 0; col < c; col += 1) {
            const canvas = document.createElement('canvas');
            canvas.width = cellW;
            canvas.height = cellH;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas unavailable');
            ctx.drawImage(img, col * (cellW + gapPx), row * (cellH + gapPx), cellW, cellH, 0, 0, cellW, cellH);
            const blob = await new Promise<Blob>((resolve, reject) => {
              canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
            });
            const idx = row * c + col + 1;
            next.push({
              url: URL.createObjectURL(blob),
              blob,
              name: `${baseName}_r${row + 1}c${col + 1}_${String(idx).padStart(2, '0')}.png`,
            });
          }
        }
        tilesRef.current = next;
        setTiles(next);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [clearTiles],
  );

  const onFile = useCallback(
    (file: File | null) => {
      if (!file || !file.type.startsWith('image/')) {
        toast.error(L('请选择图片文件', 'Please choose an image file'));
        return;
      }
      clearTiles();
      if (srcUrlRef.current) URL.revokeObjectURL(srcUrlRef.current);
      const url = URL.createObjectURL(file);
      srcUrlRef.current = url;
      setSrcUrl(url);
      const img = new Image();
      img.onload = () => {
        imgRef.current = img;
        setImgInfo({ w: img.naturalWidth, h: img.naturalHeight, name: file.name, size: file.size });
        void buildTiles(img, rows, cols, gap, file.name.replace(/\.[^.]+$/, '') || 'image');
      };
      img.onerror = () => toast.error(L('图片加载失败', 'Failed to load image'));
      img.src = url;
    },
    [buildTiles, clearTiles, cols, gap, rows, L],
  );

  useEffect(() => {
    if (!imgRef.current || !srcUrl) return;
    const timer = window.setTimeout(() => {
      const base = imgInfo?.name.replace(/\.[^.]+$/, '') || 'image';
      void buildTiles(imgRef.current!, rows, cols, gap, base);
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, cols, gap]);

  useEffect(
    () => () => {
      for (const t of tilesRef.current) URL.revokeObjectURL(t.url);
      if (srcUrlRef.current) URL.revokeObjectURL(srcUrlRef.current);
    },
    [],
  );

  const downloadOne = async (tile: Tile) => {
    await saveBlob(tile.blob, tile.name);
  };

  const downloadZip = async () => {
    if (tiles.length === 0) return;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const tile of tiles) zip.file(tile.name, tile.blob);
      const blob = await zip.generateAsync({ type: 'blob' });
      const base = (imgInfo?.name ?? 'image').replace(/\.[^.]+$/, '');
      await saveBlob(blob, `${base}_grid_${rows}x${cols}.zip`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <ToolPage
      title={t('modules.image-grid.title', '宫格切图')}
      description={t('modules.image-grid.pageDesc', '把一张图片切成多宫格，适合朋友圈 / 小红书九宫格发布，可打包为 ZIP 下载。')}
      icon={<LayoutGrid size={20} color="var(--color-accent)" />}
    >
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <ToolCard>
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed px-4 py-6 transition-colors"
              style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-2)', color: 'var(--color-text-muted)' }}
            >
              <UploadCloud size={22} color="var(--color-accent)" />
              <span className="text-[12px]">{imgInfo ? imgInfo.name : L('点击选择图片', 'Choose an image')}</span>
              {imgInfo ? (
                <span className="text-[11px]" style={{ color: 'var(--color-text-subtle)' }}>
                  {imgInfo.w} × {imgInfo.h} · {fmt(imgInfo.size)}
                </span>
              ) : null}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            />

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
                  {L('行数', 'Rows')}
                </span>
                <select className={fieldCls} style={fieldStyle} value={rows} onChange={(e) => setRows(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
                  {L('列数', 'Columns')}
                </span>
                <select className={fieldCls} style={fieldStyle} value={cols} onChange={(e) => setCols(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex items-center gap-3 text-[12px]" style={{ color: 'var(--color-text-muted)' }}>
              <span className="w-20 shrink-0">{L('格间距', 'Gap')}</span>
              <input type="range" min={0} max={40} value={gap} onChange={(e) => setGap(Number(e.target.value))} className="flex-1" style={{ accentColor: 'var(--color-accent)' }} />
              <span className="w-12 text-right tabular-nums">{gap}px</span>
            </label>

            <Button variant="primary" size="md" onClick={() => void downloadZip()} disabled={tiles.length === 0 || busy} icon={<Download size={14} />}>
              {busy ? L('生成中…', 'Generating…') : L(`下载全部 (${tiles.length} 张 ZIP)`, `Download all (${tiles.length} PNG in ZIP)`)}
            </Button>
            {srcUrl ? (
              <img src={srcUrl} alt="source preview" className="w-full rounded-[var(--radius-md)] border object-contain" style={{ borderColor: 'var(--color-border)', maxHeight: 180 }} />
            ) : null}
          </div>
        </ToolCard>

        <ToolCard title={L('切图预览', 'Tile preview')}>
          {tiles.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center text-[12px]" style={{ color: 'var(--color-text-subtle)' }}>
              {busy ? L('正在生成切图…', 'Splitting…') : L('选择图片后自动生成宫格切图', 'Pick an image to split it into tiles')}
            </div>
          ) : (
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
              {tiles.map((tile) => (
                <div key={tile.name} className="group relative overflow-hidden rounded-[var(--radius-sm)] border" style={{ borderColor: 'var(--color-border)' }}>
                  <button type="button" onClick={() => setLightbox(tile)} className="block w-full">
                    <img src={tile.url} alt={tile.name} className="block w-full" loading="lazy" decoding="async" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadOne(tile)}
                    title={L('下载此张', 'Download this tile')}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Download size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ToolCard>
      </div>

      {lightbox ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-8"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightbox(null)}
        >
          <div className="relative max-h-full max-w-full" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.url} alt={lightbox.name} className="max-h-[78vh] max-w-[86vw] rounded-[var(--radius-md)] object-contain" />
            <div className="mt-3 flex items-center justify-center gap-3">
              <Button variant="primary" size="sm" onClick={() => void downloadOne(lightbox)} icon={<Download size={13} />}>
                {L('下载此张', 'Download')}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setLightbox(null)} icon={<X size={13} />}>
                {L('关闭', 'Close')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </ToolPage>
  );
}