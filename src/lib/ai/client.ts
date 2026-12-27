import { trimBase, type AiProvider } from './settings';

// src/modules/ai-assistant/aiClient.ts
// Minimal streaming client for two provider shapes:
//   • Ollama        POST {base}/api/chat          (NDJSON)
//   • OpenAI-compat POST {base}/v1/chat/completions (SSE)
// No SDK dependency — this keeps the AI module small and works in both the
// Tauri webview and a browser.

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface StreamOptions {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
  messages: AiMessage[];
  signal?: AbortSignal;
  onToken: (token: string) => void;
}

const errorFromResponse = async (res: Response): Promise<Error> => {
  let detail = '';
  try {
    detail = (await res.text()).slice(0, 300);
  } catch {
    // ignore
  }
  return new Error(`HTTP ${res.status}${detail ? ` · ${detail}` : ''}`);
};

/** Stream a chat completion, invoking `onToken` for each text delta. */
export async function streamChat(opts: StreamOptions): Promise<void> {
  const base = trimBase(opts.baseUrl);
  const isOllama = opts.provider === 'ollama';

  const res = await fetch(
    isOllama ? `${base}/api/chat` : `${base}/v1/chat/completions`,
    {
      method: 'POST',
      signal: opts.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(isOllama || !opts.apiKey
          ? {}
          : { Authorization: `Bearer ${opts.apiKey}` }),
      },
      body: JSON.stringify(
        isOllama
          ? { model: opts.model, messages: opts.messages, stream: true }
          : {
              model: opts.model,
              messages: opts.messages,
              stream: true,
            },
      ),
    },
  );

  if (!res.ok || !res.body) throw await errorFromResponse(res);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (isOllama) {
      try {
        const json = JSON.parse(trimmed) as {
          message?: { content?: string };
          done?: boolean;
        };
        const token = json.message?.content;
        if (token) opts.onToken(token);
      } catch {
        // Ignore partial JSON lines.
      }
      return;
    }
    // OpenAI SSE: "data: {...}" / "data: [DONE]"
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const json = JSON.parse(payload) as {
        choices?: { delta?: { content?: string } }[];
      };
      const token = json.choices?.[0]?.delta?.content;
      if (token) opts.onToken(token);
    } catch {
      // Ignore keep-alive comments and partial JSON.
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) handleLine(line);
  }
  if (buffer) handleLine(buffer);
}

/** Probe an endpoint and return available model ids (best-effort). */
export async function listModels(
  provider: AiProvider,
  baseUrl: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const base = trimBase(baseUrl);
  const res = await fetch(
    provider === 'ollama' ? `${base}/api/tags` : `${base}/v1/models`,
    {
      signal,
      headers:
        provider === 'openai' && apiKey
          ? { Authorization: `Bearer ${apiKey}` }
          : undefined,
    },
  );
  if (!res.ok) throw await errorFromResponse(res);
  const json = (await res.json()) as {
    models?: { name?: string }[];
    data?: { id?: string }[];
  };
  return provider === 'ollama'
    ? (json.models ?? []).map((m) => m.name ?? '').filter(Boolean)
    : (json.data ?? []).map((m) => m.id ?? '').filter(Boolean);
}
