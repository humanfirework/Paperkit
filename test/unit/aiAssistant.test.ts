import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseReply } from '../../src/modules/ai-assistant/actions';
import { streamChat } from '../../src/lib/ai/client';

// src/test — AI assistant protocol tests.
// These pin the two provider stream parsers and the <open module> action
// protocol without needing a live Ollama/OpenAI endpoint.

const streamOf = (chunks: string[]): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      for (const chunk of chunks) controller.enqueue(enc.encode(chunk));
      controller.close();
    },
  });

const baseOptions = {
  baseUrl: 'http://localhost:11434',
  model: 'test',
  apiKey: '',
  messages: [{ role: 'user' as const, content: 'hi' }],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('parseReply', () => {
  it('extracts known module ids and strips the tags', () => {
    const reply = parseReply(
      '先压缩图片 <open module="image-compressor"/>，再转 Word <open module="pdf-to-word"/><open module="not-a-module"/>',
    );
    expect(reply.moduleIds).toEqual(['image-compressor', 'pdf-to-word']);
    expect(reply.text).not.toContain('<open');
    expect(reply.text).toContain('先压缩图片');
  });

  it('deduplicates repeated ids', () => {
    const reply = parseReply(
      '<open module="pdf-to-word"/><open module="pdf-to-word"/>',
    );
    expect(reply.moduleIds).toEqual(['pdf-to-word']);
  });
});

describe('streamChat', () => {
  it('parses Ollama NDJSON tokens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          streamOf([
            '{"message":{"content":"你好"},"done":false}\n',
            '{"message":{"content":"！"},"done":true}\n',
          ]),
          { status: 200 },
        ),
      ),
    );

    const tokens: string[] = [];
    await streamChat({
      ...baseOptions,
      provider: 'ollama',
      onToken: (t) => tokens.push(t),
    });
    expect(tokens.join('')).toBe('你好！');
  });

  it('parses OpenAI-compatible SSE tokens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          streamOf([
            'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
            'data: {"choices":[{"delta":{"content":" there"}}]}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200 },
        ),
      ),
    );

    const tokens: string[] = [];
    await streamChat({
      ...baseOptions,
      provider: 'openai',
      baseUrl: 'https://api.example.com',
      onToken: (t) => tokens.push(t),
    });
    expect(tokens.join('')).toBe('Hi there');
  });

  it('throws a readable error on a non-2xx response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('model not found', { status: 404 })),
    );
    await expect(
      streamChat({
        ...baseOptions,
        provider: 'ollama',
        onToken: () => {},
      }),
    ).rejects.toThrow(/404/);
  });
});
