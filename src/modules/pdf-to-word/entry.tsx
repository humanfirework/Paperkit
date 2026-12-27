import { FileType2 } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/pdf-to-word/entry.tsx
// Text-based PDF → editable DOCX (pdf.js extraction + docx writer).

export default defineModule({
  id: 'pdf-to-word',
  category: 'document',
  title: 'PDF 转 Word',
  titleKey: 'modules.pdf-to-word.title',
  icon: FileType2,
  formats: ['PDF', 'DOCX'],
  description: '提取文本生成可编辑的 .docx',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['pdf', 'word', 'docx', 'convert'],
  },
  render: lazyModule(() => import('./PdfToWordPage')),
});
