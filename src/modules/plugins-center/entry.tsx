import { Boxes } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/plugins-center/entry.tsx
// Launcher-level module: Plugin Center. Auto-discovered by the registry via
// import.meta.glob('../modules/*/entry.tsx'). Page chunk is lazy-loaded so
// the placeholder doesn't bloat the initial bundle.

export default defineModule({
  id: 'plugins-center',
  category: 'launcher',
  kind: 'system',
  title: '插件中心',
  titleKey: 'modules.plugins-center.title',
  icon: Boxes,
  formats: [],
  description: '浏览、安装与管理第三方插件',
  metadata: {
    version: '0.1.0',
    builtin: true,
    permissions: [],
    tags: ['launcher', 'plugins', 'market'],
  },
  render: lazyModule(() => import('./PluginsCenterPage')),
});
