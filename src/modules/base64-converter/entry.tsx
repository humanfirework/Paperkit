import { Braces } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/base64-converter/entry.tsx
// Base64 studio: text encode/decode (URL-safe, no padding), file → Base64
// with previews, and Base64/Data URL → restored file preview & download.

export default defineModule({
  id: 'base64-converter',
  category: 'utility',
  title: 'Base64 工作室',
  icon: Braces,
  formats: ['TXT', 'PNG', 'JPG', 'GIF', 'PDF', '任意文件'],
  description: '文本 / 文件 Base64 编解码，支持 URL-safe、无填充、图片音频预览还原',
  metadata: {
    version: '0.2.0',
    tags: ['base64', 'base64url', 'encode', 'decode', 'dataurl', '图片', '文件', '编码', '解码'],
  },
  render: lazyModule(() => import('./Base64ConverterPage')),
});