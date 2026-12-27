import { Hash } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'hash-tools',
  category: 'developer',
  title: '哈希计算',
  icon: Hash,
  formats: ['TXT', 'FILE'],
  description: '计算文本或文件的 MD5 / SHA-1 / SHA-256 / SHA-512 并比对',
  metadata: { version: '0.1.0', tags: ['hash', 'md5', 'sha', 'sha256', 'checksum', '哈希', '校验', '摘要'] },
  render: lazyModule(() => import('./HashToolsPage')),
});