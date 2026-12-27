import { LayoutGrid } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'image-grid',
  category: 'image',
  title: '宫格切图',
  icon: LayoutGrid,
  formats: ['PNG', 'JPG', 'WebP'],
  description: '把图片切成 2×2 至 6×6 的九宫格 / 朋友圈多图并打包下载',
  metadata: { version: '0.1.0', tags: ['grid', 'split', '九宫格', '切图', '宫格', '图片', 'image'] },
  render: lazyModule(() => import('./ImageGridPage')),
});