import { Clock } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'timestamp-tools',
  category: 'developer',
  title: '时间戳转换',
  icon: Clock,
  formats: ['TXT'],
  description: 'Unix 时间戳与日期互转，支持秒 / 毫秒与本地 / UTC',
  metadata: { version: '0.1.0', tags: ['timestamp', 'unix', 'time', 'date', '时间戳', '时间', '日期'] },
  render: lazyModule(() => import('./TimestampToolsPage')),
});