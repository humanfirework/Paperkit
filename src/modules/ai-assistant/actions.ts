import { REGISTRY } from '../../registry/registry';

// src/modules/ai-assistant/actions.ts
// The assistant is not only a chat box: it can point at a tool. Instead of
// asking the model for structured tool calls (not every local model supports
// them), the system prompt teaches one tiny tag:
//
//   <open module="image-compressor"/>
//
// We strip those tags from the rendered text and turn them into buttons.
// Unknown ids are ignored, so a hallucinated module can never break the UI.

const TAG_RE = /<open\s+module\s*=\s*["']([a-z0-9-]+)["']\s*\/?>/gi;

export interface ParsedReply {
  text: string;
  moduleIds: string[];
}

export function parseReply(raw: string): ParsedReply {
  const ids: string[] = [];
  const text = raw
    .replace(TAG_RE, (_m, id: string) => {
      if (REGISTRY.byId[id] && !ids.includes(id)) ids.push(id);
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, moduleIds: ids };
}
