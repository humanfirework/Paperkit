import { FileDiff } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'text-diff',
  category: 'developer',
  title: '文本对比',
  icon: FileDiff,
  formats: ['TXT'],
  description: '逐行对比两段文本，高亮新增与删除的行',
  metadata: { version: '0.1.0', tags: ['diff', 'compare', 'text', '对比', '比较', '差异'] },
  render: lazyModule(() => import('./TextDiffPage')),
});