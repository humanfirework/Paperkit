import { FileSpreadsheet } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/pdf-to-excel/entry.tsx
// PDF → XLSX using positional text extraction (rows by baseline, cells by
// horizontal gaps).

export default defineModule({
  id: 'pdf-to-excel',
  category: 'document',
  title: 'PDF 转 Excel',
  titleKey: 'modules.pdf-to-excel.title',
  icon: FileSpreadsheet,
  formats: ['PDF', 'XLSX'],
  description: '按行与列提取文本生成 .xlsx',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['pdf', 'excel', 'xlsx', 'table', 'convert'],
  },
  render: lazyModule(() => import('./PdfToExcelPage')),
});
