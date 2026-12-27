import { Ruler } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'unit-converter',
  category: 'calc',
  title: '单位换算',
  icon: Ruler,
  formats: ['TXT'],
  description: '长度、重量、温度、面积、体积、存储与时间单位换算',
  metadata: { version: '0.1.0', tags: ['unit', 'convert', 'length', 'weight', 'temperature', '单位', '换算', '换算器'] },
  render: lazyModule(() => import('./UnitConverterPage')),
});