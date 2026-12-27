import { FileText } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/pdf-tools/entry.tsx
// PDF toolkit: merge / extract page ranges / compress / images→PDF. All
// operations run client-side with pdf-lib, so they work in the desktop
// webview and the browser preview alike.

export default defineModule({
  id: 'pdf-tools',
  category: 'document',
  title: 'PDF 工具',
  icon: FileText,
  formats: ['PDF', 'JPG', 'PNG'],
  description: 'PDF 合并 / 提取页面 / 压缩 / 图片转 PDF',
  metadata: { tags: ['pdf', '合并', '拆分', '提取页面', '压缩', '转图片', '转pdf', 'merge', 'split', 'compress'] },
  render: lazyModule(() => import('./PdfToolsPage')),
});
