import { Bot } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

// src/modules/ai-assistant/entry.tsx
// Launcher-level module: AI Assistant. Local-first (Ollama) + any
// OpenAI-compatible endpoint, with a module-aware action protocol.

export default defineModule({
  id: 'ai-assistant',
  category: 'launcher',
  kind: 'system',
  title: 'AI 助手',
  titleKey: 'modules.ai-assistant.title',
  icon: Bot,
  formats: [],
  description: '本地 Ollama + 云端 LLM，能直接打开工具',
  metadata: {
    version: '0.2.0',
    builtin: true,
    permissions: ['http:fetch'],
    tags: ['launcher', 'ai', 'llm', 'ollama', 'chat'],
  },
  render: lazyModule(() => import('./AiAssistantPage')),
});
