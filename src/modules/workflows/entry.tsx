import { Workflow } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/workflows/entry.tsx
// Launcher-level module: Workflows. Visual node-based automation editor.
// Page chunk is lazy-loaded so the placeholder doesn't bloat the initial bundle.

export default defineModule({
  id: 'workflows',
  category: 'launcher',
  kind: 'system',
  title: '工作流',
  titleKey: 'modules.workflows.title',
  icon: Workflow,
  formats: [],
  description: '可视化节点编排 — 串联模块成自动化流水线',
  metadata: {
    version: '0.1.0',
    builtin: true,
    permissions: [],
    tags: ['launcher', 'workflows', 'automation'],
  },
  render: lazyModule(() => import('./WorkflowsPage')),
});
