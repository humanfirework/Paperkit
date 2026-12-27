import { Package } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/mpkg-extractor/entry.tsx
// Stage 3 MPKG (Wallpaper Engine package) extractor: pulls the embedded MP4
// stream out of .mpkg files via the Python sidecar's `convert.mpkg` method.
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'mpkg-extractor',
  category: 'video',
  title: 'MPKG 提取',
  icon: Package,
  formats: ['MPKG'],
  description: '从 Wallpaper Engine .mpkg 包中提取内嵌的 MP4 视频流',
  metadata: { tags: ['mpkg', '壁纸', 'wallpaper engine', '动态壁纸', '提取', '视频', 'mp4', 'extract'] },
  render: lazyModule(() => import('./MpkgExtractorPage')),
});
