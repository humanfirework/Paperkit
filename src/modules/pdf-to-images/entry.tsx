import { Images } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/pdf-to-images/entry.tsx
// Renders every PDF page to PNG with pdf.js and packs them into a ZIP.

export default defineModule({
  id: 'pdf-to-images',
  category: 'document',
  title: 'PDF 转图片',
  titleKey: 'modules.pdf-to-images.title',
  icon: Images,
  formats: ['PDF', 'PNG', 'ZIP'],
  description: '逐页渲染为 PNG 并打包 ZIP',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['pdf', 'png', 'image', 'convert'],
  },
  render: lazyModule(() => import('./PdfToImagesPage')),
});
