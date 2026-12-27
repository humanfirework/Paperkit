import { KeyRound } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'jwt-decoder',
  category: 'developer',
  title: 'JWT 解析',
  icon: KeyRound,
  formats: ['TXT'],
  description: '解码 JWT 的 Header / Payload，查看过期时间',
  metadata: { version: '0.1.0', tags: ['jwt', 'token', 'json', 'auth', '解析', '令牌'] },
  render: lazyModule(() => import('./JwtDecoderPage')),
});