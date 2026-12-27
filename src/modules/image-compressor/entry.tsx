import { Minimize2 } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/image-compressor/entry.tsx
// Task 5.2 — Batch image compressor. Auto-discovered by the registry via
// import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'image-compressor',
  category: 'image',
  title: '图片压缩',
  icon: Minimize2,
  formats: ['JPG', 'PNG', 'WebP'],
  description: '批量图片压缩，支持质量、格式与压缩率对比',
  metadata: { tags: ['图片', '压缩', '画质', '体积', 'jpg', 'png', 'webp', 'compress', 'image'] },
  render: lazyModule(() => import('./ImageCompressorPage')),
});
