import { Archive } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/archive/entry.tsx
// Stage 3.9 — Archive compress / extract (ZIP with AES-256, 7z, TAR).
// Auto-discovered by the registry via import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'archive',
  category: 'archive',
  title: '归档压缩',
  icon: Archive,
  formats: ['ZIP', '7z', 'TAR'],
  description: '压缩 / 解压归档，支持 ZIP (AES-256) / 7z / TAR，可设密码',
  metadata: { tags: ['zip', '7z', 'tar', '解压', '解压缩', '压缩', '打包', 'unzip', 'extract', 'password'] },
  render: lazyModule(() => import('./ArchivePage')),
});
