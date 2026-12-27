import { Table2 } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/sheets/entry.tsx
// Lightweight spreadsheet: multiple sheets, A1 formulas, CSV/XLSX import and
// export, local autosave.

export default defineModule({
  id: 'sheets',
  category: 'document',
  title: '表格',
  titleKey: 'modules.sheets.title',
  icon: Table2,
  formats: ['CSV', 'XLSX'],
  description: '轻量表格：多工作表、公式、CSV / XLSX 导入导出',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['document', 'sheet', 'excel', 'xlsx', 'csv', 'office'],
  },
  render: lazyModule(() => import('./SheetsPage')),
});
