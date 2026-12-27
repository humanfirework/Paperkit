import { Image as ImageIcon } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/image-converter/entry.tsx
// Stage 3 image converter: format / quality / scale / rotate / flip / EXIF /
// crop, driven by the Python sidecar's `convert.image` method.
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'image-converter',
  category: 'image',
  title: '图片转换',
  icon: ImageIcon,
  formats: [
    'PNG',
    'JPG',
    'WebP',
    'BMP',
    'GIF',
    'ICO',
    'TIFF',
    'AVIF',
  ],
  description: '批量图片格式互转，支持按张裁剪、压缩、旋转、翻转、缩放与文字水印',
  metadata: { tags: ['图片', '格式转换', '裁剪', '旋转', '翻转', '缩放', '水印', 'png', 'jpg', 'webp', 'bmp', 'ico', 'tiff', 'avif', 'image', 'convert'] },
  render: lazyModule(() => import('./ImageConverterPage')),
});
