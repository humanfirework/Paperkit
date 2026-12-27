import { Camera } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/screenshot/entry.tsx
// Screen capture → region select → annotate (rect/arrow/pen/mosaic) →
// copy to clipboard or save as PNG.

export default defineModule({
  id: 'screenshot',
  category: 'utility',
  title: '截图',
  titleKey: 'modules.screenshot.title',
  icon: Camera,
  formats: ['PNG'],
  description: '选区截屏 + 标注，复制或保存 PNG',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['screenshot', 'capture', 'annotate', 'image'],
  },
  render: lazyModule(() => import('./ScreenshotPage')),
});
