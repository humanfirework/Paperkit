import { Music } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/ncm-decryptor/entry.tsx
// Stage 3.6 — NCM (NetEase Cloud Music encrypted) decryptor. The registry
// auto-discovers this file via import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'ncm-decryptor',
  category: 'audio',
  title: 'NCM 解密',
  icon: Music,
  formats: ['NCM', 'MP3', 'FLAC'],
  description: '解密 .ncm 加密音频，输出 MP3 / FLAC 并保留元数据与封面',
  metadata: { tags: ['ncm', '网易云', '音乐', '解密', 'netease', 'mp3', 'flac', '音频', 'convert'] },
  render: lazyModule(() => import('./NcmDecryptorPage')),
});
