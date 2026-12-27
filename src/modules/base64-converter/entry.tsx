import { Binary } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/base64-converter/entry.tsx
// Task 5.6 — Image to Base64 (data-url or raw). Auto-discovered by the
// registry via import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'base64-converter',
  category: 'utility',
  title: 'Base64 转换',
  icon: Binary,
  formats: ['PNG', 'JPG', 'GIF', 'WebP', 'SVG', 'BMP'],
  description: '图片转 Base64（data-url 或 raw）',
  metadata: { tags: ['base64', '图片', '编码', '解码', 'dataurl', 'image', 'encode'] },
  render: lazyModule(() => import('./Base64ConverterPage')),
});
