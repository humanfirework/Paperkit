import { Binary } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'base-converter',
  category: 'developer',
  title: '进制转换',
  icon: Binary,
  formats: ['TXT'],
  description: '2～36 任意进制互转，支持超大整数',
  metadata: { version: '0.1.0', tags: ['base', 'hex', 'binary', 'octal', 'radix', '进制', '二进制', '十六进制'] },
  render: lazyModule(() => import('./BaseConverterPage')),
});