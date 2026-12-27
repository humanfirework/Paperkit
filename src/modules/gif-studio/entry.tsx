import { Film } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/gif-studio/entry.tsx
// Task 4.2 — GIF studio module entry. Registers a single module that hosts 8
// sub-functions (extract / compose / optimize / reverse / speed / crop /
// watermark / to-video) switched via SegmentedControl inside GifStudioPage.
// Page chunk is lazy-loaded via lazyModule() (which transparently handles
// the named-export pattern of GifStudioPage) so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'gif-studio',
  category: 'image',
  title: 'GIF 工作室',
  titleKey: 'modules.gif-studio.title',
  description: 'GIF 拆帧/合成/优化/反向/调速/裁剪/水印/转视频',
  icon: Film,
  formats: ['gif', 'png', 'jpg', 'jpeg', 'mp4', 'webm'],
  metadata: { tags: ['gif', '动图', '拆帧', '合成', '优化', '倒放', '调速', '裁剪', '水印', '转视频', 'animation'] },
  render: lazyModule(() => import('./GifStudioPage')),
});
