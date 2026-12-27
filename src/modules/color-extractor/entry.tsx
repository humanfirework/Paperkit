import { Palette } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/color-extractor/entry.tsx
// Task 5.5 — Image palette extractor. Auto-discovered by the registry via
// import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'color-extractor',
  category: 'utility',
  title: '颜色提取',
  icon: Palette,
  formats: ['PNG', 'JPG', 'WebP', 'BMP'],
  description: '从图片中提取主色调，点击复制 HEX',
  metadata: { tags: ['颜色', '配色', '色板', '主色', 'hex', '取色', 'palette', 'color', '壁纸'] },
  render: lazyModule(() => import('./ColorExtractorPage')),
});
