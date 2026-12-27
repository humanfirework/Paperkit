// src/modules/image-converter/types.ts
// Local option model for the image converter. `toImageOptions` maps the UI
// options to the Rust `converters::image::ImageOptions` struct shape
// (snake_case serde fields) consumed by the `convert_image` Tauri command.

export type ImageFormat =
  | 'PNG'
  | 'JPG'
  | 'WebP'
  | 'BMP'
  | 'GIF'
  | 'ICO'
  | 'TIFF'
  | 'AVIF'
  | 'HEIC'
  | 'JXL';

export const IMAGE_FORMATS: ImageFormat[] = [
  'PNG',
  'JPG',
  'WebP',
  'BMP',
  'GIF',
  'ICO',
  'TIFF',
  'AVIF',
  'HEIC',
  'JXL',
];

/** Formats that accept a quality slider (1-100). */
export const LOSSY_FORMATS: ReadonlySet<ImageFormat> = new Set<ImageFormat>([
  'JPG',
  'WebP',
]);

export type RotateOption = 0 | 90 | 180 | 270;

/** Watermark anchor position on the output image. */
export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export interface WatermarkOptions {
  text: string;
  position: WatermarkPosition;
  /** 0-100, mapped to 0.0-1.0 alpha for the sidecar. */
  opacity: number;
}

export interface ImageOptions {
  format: ImageFormat;
  /** 1-100, used for JPG/WebP. */
  quality: number;
  scaleEnabled: boolean;
  /** 0 = auto / keep original. */
  width: number;
  height: number;
  keepAspect: boolean;
  rotate: RotateOption;
  flipH: boolean;
  flipV: boolean;
  /** true = strip EXIF metadata; false = keep. */
  stripExif: boolean;
  /** Absolute output directory. Empty = same dir as source. */
  outputDir: string;
  /** Text watermark options; null = no watermark. */
  watermark: WatermarkOptions | null;
}

/** Crop rectangle in image pixel coordinates: [x, y, w, h]. */
export type CropBox = [number, number, number, number];

export const DEFAULT_IMAGE_OPTIONS: ImageOptions = {
  format: 'WebP',
  quality: 85,
  scaleEnabled: false,
  width: 0,
  height: 0,
  keepAspect: true,
  rotate: 0,
  flipH: false,
  flipV: false,
  stripExif: false,
  outputDir: '',
  watermark: null,
};

/** All selectable watermark positions, in grid order. */
export const WATERMARK_POSITIONS: WatermarkPosition[] = [
  'top-left',
  'top-right',
  'center',
  'bottom-left',
  'bottom-right',
];

/**
 * Map UI options → Rust `converters::image::ImageOptions` struct (snake_case
 * serde fields). Consumed by the `convert_image` Tauri command.
 *
 * Notes:
 * - `outputDir` is NOT part of ImageOptions — it's a separate `output_dir`
 *   command parameter.
 * - Crop is not supported by the Rust converter (no `crop_box` field); the
 *   CropDialog remains in the UI for future use but crop is not applied.
 * - `quality` is only emitted for lossy formats; null otherwise.
 * - Watermark is only emitted when non-null AND has non-empty text.
 */
export const toImageOptions = (
  o: ImageOptions,
): Record<string, unknown> => {
  const isLossy = LOSSY_FORMATS.has(o.format);
  const resize =
    o.scaleEnabled && (o.width > 0 || o.height > 0)
      ? {
          width: o.width > 0 ? o.width : null,
          height: o.height > 0 ? o.height : null,
          mode: o.keepAspect ? 'fit' : 'exact',
        }
      : null;

  let watermark: Record<string, unknown> | null = null;
  if (o.watermark && o.watermark.text.trim().length > 0) {
    watermark = {
      text: o.watermark.text,
      position: o.watermark.position,
      // UI exposes 0-100; Rust expects 0.0-1.0 alpha.
      opacity: o.watermark.opacity / 100,
      font_size: null,
      color: null,
    };
  }

  return {
    format: o.format.toLowerCase(),
    quality: isLossy ? o.quality : null,
    resize,
    rotate: o.rotate || null,
    flip_h: o.flipH || null,
    flip_v: o.flipV || null,
    strip_exif: o.stripExif || null,
    watermark,
  };
};
