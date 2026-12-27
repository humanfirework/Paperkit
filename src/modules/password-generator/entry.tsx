import { ShieldCheck } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'password-generator',
  category: 'utility',
  title: '密码生成',
  icon: ShieldCheck,
  formats: ['TXT'],
  description: '使用加密随机数生成高强度密码，可自定义字符集',
  metadata: { version: '0.1.0', tags: ['password', 'random', 'generator', '密码', '随机', '强密码'] },
  render: lazyModule(() => import('./PasswordGeneratorPage')),
});