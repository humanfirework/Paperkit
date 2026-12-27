import { Type } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/text-tools/entry.tsx
// Everyday text utilities: JSON pretty/minify, URL encode/decode, case
// conversion, line de-duplication and character counts. No dependencies.

export default defineModule({
  id: 'text-tools',
  category: 'utility',
  title: '文本工具',
  titleKey: 'modules.text-tools.title',
  icon: Type,
  formats: ['TXT', 'JSON'],
  description: 'JSON 格式化、URL 编解码、大小写、行去重、字数统计',
  metadata: {
    version: '0.1.0',
    builtin: true,
    tags: ['text', 'json', 'url', 'encode', 'utility'],
  },
  render: lazyModule(() => import('./TextToolsPage')),
});
