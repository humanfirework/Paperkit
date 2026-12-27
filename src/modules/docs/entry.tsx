import { NotebookPen } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/docs/entry.tsx
// Lightweight Word-like document editor. Opens .docx / .html / text, supports
// editable tables, exports .docx or .html, and prints to PDF. Autosaves a
// local draft.

export default defineModule({
  id: 'docs',
  category: 'document',
  title: '文档',
  titleKey: 'modules.docs.title',
  icon: NotebookPen,
  formats: ['DOCX', 'HTML', 'PDF'],
  description: '轻量文档编辑器：表格编辑，打开 .docx，导出 Word / HTML / PDF',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['document', 'docx', 'word', 'editor', 'office'],
  },
  render: lazyModule(() => import('./DocsPage')),
});
