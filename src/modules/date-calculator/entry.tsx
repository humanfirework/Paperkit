import { CalendarDays } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'date-calculator',
  category: 'calc',
  title: '日期计算',
  icon: CalendarDays,
  formats: ['TXT'],
  description: '计算两个日期间隔、年龄与日期加减',
  metadata: { version: '0.1.0', tags: ['date', 'age', 'days', 'calendar', '日期', '天数', '年龄'] },
  render: lazyModule(() => import('./DateCalculatorPage')),
});