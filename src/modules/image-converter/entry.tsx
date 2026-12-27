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
    'HEIC',
    'JXL',
  ],
  description: '批量图片格式互转，支持裁剪、压缩、旋转、翻转、缩放与 EXIF 剥离',
  render: lazyModule(() => import('./ImageConverterPage')),
});
