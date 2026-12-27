import { FileText } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'pdf-to-markdown',
  category: 'document',
  title: 'PDF 转 Markdown',
  icon: FileText,
  formats: ['PDF', 'MD'],
  description: '提取 PDF 文字生成 Markdown，表格按行列还原',
  metadata: { version: '0.1.0', tags: ['pdf', 'markdown', 'md', 'txt', 'text', '转换', '文档'] },
  render: lazyModule(() => import('./PdfToMarkdownPage')),
});