// src/player/theme/aiTheme.ts
// Optional AI-driven theme enhancement. When the user configures a Gemini or
// OpenAI-compatible API key in player settings, we ask the model to nudge the
// cover-extracted palette toward a moodier, more immersive scheme + emit
// shader tuning parameters. Falls back to the raw extracted theme when no key
// is set or the request fails.
//
// The AI is invoked at most once per track (cached 24h in localStorage) so we
// don't burn tokens on every render.

import type { Theme } from '../types';

// ---------------------------------------------------------------------------
// Config (read from the player settings store via getState)
// ---------------------------------------------------------------------------

export interface AiThemeConfig {
  enabled: boolean;
  provider: 'gemini' | 'openai';
  apiKey: string;
  model: string;
}

/** Default config (everything off). The PlayerSettings panel writes the real
 *  values into a persisted store — we read them lazily via a getter so this
 *  module stays decoupled from the store implementation. */
let configGetter: () => AiThemeConfig = () => ({
  enabled: false,
  provider: 'openai',
  apiKey: '',
  model: 'gpt-4o-mini',
});

/** Install the config getter (called once by PlayerSettings on mount). */
export function setAiThemeConfigGetter(getter: () => AiThemeConfig): void {
  configGetter = getter;
}

// ---------------------------------------------------------------------------
// Cache (24h, keyed by track id)
// ---------------------------------------------------------------------------

interface CacheEntry {
  theme: Theme;
  ts: number;
}
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, CacheEntry>();

// ---------------------------------------------------------------------------
// AI request
// ---------------------------------------------------------------------------

/** Build the prompt for the model. */
function buildPrompt(baseTheme: Theme, lyricsSummary: string): string {
  return [
    'You are a color designer for an immersive music visualizer.',
    'Given a base palette extracted from album art and a short lyric excerpt,',
    'return a JSON object with an enhanced palette and shader parameters.',
    '',
    `Base palette: ${JSON.stringify(baseTheme)}`,
    `Lyric excerpt: "${lyricsSummary.slice(0, 200)}"`,
    '',
    'Respond with ONLY valid JSON (no markdown) in this exact shape:',
    '{',
    '  "primary": "#RRGGBB",',
    '  "secondary": "#RRGGBB",',
    '  "background": "#RRGGBB",  // dark, moody',
    '  "text": "#RRGGBB",        // high contrast vs background',
    '  "accent": "#RRGGBB",      // vibrant',
    '  "shaderParams": { "intensity": 0.0-1.0, "speed": 0.0-1.0 }',
    '}',
  ].join('\n');
}

/** Parse the model's text response into a Theme (best-effort). */
function parseAiResponse(text: string, fallback: Theme): Theme {
  // Strip markdown code fences if present.
  const cleaned = text.replace(/```json\n?/g, '').replace(/```/g, '').trim();
  try {
    const obj = JSON.parse(cleaned) as Partial<Theme> & {
      shaderParams?: Record<string, number>;
    };
    // Validate hex strings.
    const isHex = (v: unknown): v is string =>
      typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
    return {
      primary: isHex(obj.primary) ? obj.primary : fallback.primary,
      secondary: isHex(obj.secondary) ? obj.secondary : fallback.secondary,
      background: isHex(obj.background) ? obj.background : fallback.background,
      text: isHex(obj.text) ? obj.text : fallback.text,
      accent: isHex(obj.accent) ? obj.accent : fallback.accent,
      shaderParams: obj.shaderParams ?? fallback.shaderParams,
    };
  } catch {
    return fallback;
  }
}

/** Call the configured provider. Both Gemini and OpenAI expose a
 *  chat/completions-style endpoint; we use the OpenAI-compatible path for
 *  both (Gemini's OpenAI shim at /openai/v1/chat/completions). */
async function callModel(
  config: AiThemeConfig,
  prompt: string,
): Promise<string> {
  const baseUrl =
    config.provider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta/openai'
      : 'https://api.openai.com/v1';
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 300,
    }),
  });
  if (!res.ok) {
    throw new Error(`AI request failed: ${res.status} ${res.statusText}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? '';
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Enhance a base theme via AI. Returns the base theme unchanged when AI is
 *  disabled or the request fails. Results are cached 24h per trackId. */
export async function enhanceThemeWithAi(
  trackId: string,
  baseTheme: Theme,
  lyricsSummary: string,
): Promise<Theme> {
  const config = configGetter();
  if (!config.enabled || !config.apiKey) return baseTheme;

  const cached = cache.get(trackId);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.theme;
  }

  try {
    const prompt = buildPrompt(baseTheme, lyricsSummary);
    const text = await callModel(config, prompt);
    const enhanced = parseAiResponse(text, baseTheme);
    cache.set(trackId, { theme: enhanced, ts: Date.now() });
    return enhanced;
  } catch (err) {
    console.warn('[aiTheme] enhancement failed, using base theme:', err);
    return baseTheme;
  }
}
