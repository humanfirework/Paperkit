import { Regex } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'regex-tester',
  category: 'developer',
  title: '正则测试',
  icon: Regex,
  formats: ['TXT'],
  description: '实时测试正则表达式，查看匹配位置与捕获分组',
  metadata: { version: '0.1.0', tags: ['regex', 'regexp', 'pattern', '正则', '匹配', '表达式'] },
  render: lazyModule(() => import('./RegexTesterPage')),
});