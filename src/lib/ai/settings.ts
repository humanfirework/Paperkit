import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// src/modules/ai-assistant/useAiSettings.ts
// Provider configuration for the AI assistant. Local-first: Ollama is the
// default; an OpenAI-compatible endpoint is the fallback. Stored in
// localStorage — this is a local tool, not a cloud account.

export type AiProvider = 'ollama' | 'openai';

export interface AiSettingsState {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  setProvider: (p: AiProvider) => void;
  setBaseUrl: (v: string) => void;
  setModel: (v: string) => void;
  setApiKey: (v: string) => void;
}

export const AI_DEFAULTS: Record<AiProvider, { baseUrl: string; model: string }> = {
  ollama: { baseUrl: 'http://localhost:11434', model: 'qwen2.5:7b' },
  openai: { baseUrl: 'https://api.openai.com', model: 'gpt-4o-mini' },
};

export const useAiSettings = create<AiSettingsState>()(
  persist(
    (set, get) => ({
      provider: 'ollama',
      baseUrl: AI_DEFAULTS.ollama.baseUrl,
      model: AI_DEFAULTS.ollama.model,
      apiKey: '',
      setProvider: (provider) => {
        const prev = get().provider;
        const prevDefaults = AI_DEFAULTS[prev];
        // Only swap the URL/model when they still hold the other provider's
        // defaults, so a user-edited endpoint survives provider switches.
        const next = AI_DEFAULTS[provider];
        set((s) => ({
          provider,
          baseUrl: s.baseUrl === prevDefaults.baseUrl ? next.baseUrl : s.baseUrl,
          model: s.model === prevDefaults.model ? next.model : s.model,
        }));
      },
      setBaseUrl: (baseUrl) => set({ baseUrl }),
      setModel: (model) => set({ model }),
      setApiKey: (apiKey) => set({ apiKey }),
    }),
    { name: 'paperkit-ai' },
  ),
);

/** Normalise a user-entered endpoint (strip trailing slashes / repeated /v1). */
export const trimBase = (base: string): string =>
  base.trim().replace(/\/+$/, '').replace(/\/v1$/, '');
