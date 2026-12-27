// src/modules/text-tools/textUtils.ts
// Pure helpers for the text toolbox. Kept DOM-free so they are easy to test.

export type CaseMode = 'upper' | 'lower' | 'title';

export interface JsonResult {
  ok: boolean;
  value: string;
  error?: string;
}

/** Pretty-print JSON; returns a readable error instead of throwing. */
export function formatJson(text: string, indent = 2): JsonResult {
  try {
    return { ok: true, value: JSON.stringify(JSON.parse(text), null, indent) };
  } catch (err) {
    return {
      ok: false,
      value: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Minify JSON (no indentation). */
export function minifyJson(text: string): JsonResult {
  return formatJson(text, 0);
}

/** Encode / decode a URI component without throwing at call sites. */
export function encodeUrl(text: string): JsonResult {
  try {
    return { ok: true, value: encodeURIComponent(text) };
  } catch (err) {
    return {
      ok: false,
      value: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function decodeUrl(text: string): JsonResult {
  try {
    return { ok: true, value: decodeURIComponent(text) };
  } catch (err) {
    return {
      ok: false,
      value: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Case conversion; CJK characters are left untouched. */
export function convertCase(text: string, mode: CaseMode): string {
  if (mode === 'upper') return text.toLocaleUpperCase();
  if (mode === 'lower') return text.toLocaleLowerCase();
  return text.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const [first, ...rest] = Array.from(word);
    return first.toLocaleUpperCase() + rest.join('').toLocaleLowerCase();
  });
}

export interface DedupeOptions {
  /** Trim each line before comparing / outputting. */
  trim?: boolean;
  /** Sort the remaining lines. */
  sort?: boolean;
  /** Drop blank lines. */
  dropEmpty?: boolean;
}

/** Remove duplicate lines, preserving first-seen order by default. */
export function dedupeLines(text: string, options: DedupeOptions = {}): string {
  const { trim = true, sort = false, dropEmpty = true } = options;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = trim ? raw.trim() : raw;
    if (dropEmpty && !line) continue;
    if (seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  if (sort) out.sort((a, b) => a.localeCompare(b));
  return out.join('\n');
}

export interface TextStats {
  chars: number;
  charsNoSpaces: number;
  words: number;
  lines: number;
  cjk: number;
}

/** Character / word / line counts (CJK counts as words). */
export function textStats(text: string): TextStats {
  const chars = Array.from(text).length;
  const charsNoSpaces = Array.from(text.replace(/\s/g, '')).length;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const latinWords = text
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word)).length;
  return {
    chars,
    charsNoSpaces,
    words: cjk + latinWords,
    lines: text ? text.split(/\r?\n/).length : 0,
    cjk,
  };
}
