import { QrCode } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/qr-tools/entry.tsx
// Task 5.1 — QR generator + parser. Auto-discovered by the registry via
// import.meta.glob('../modules/*/entry.tsx').
// Page chunk is lazy-loaded via lazyModule() so it is code-split out of the
// initial bundle.

export default defineModule({
  id: 'qr-tools',
  category: 'utility',
  title: '二维码工具',
  icon: QrCode,
  formats: ['PNG', 'JPG', 'SVG'],
  description: '生成与解析二维码（文本/URL，PNG/SVG）',
  metadata: { tags: ['qr', '二维码', '扫码', '生成', '解析', 'qrcode'] },
  render: lazyModule(() => import('./QrToolsPage')),
});
