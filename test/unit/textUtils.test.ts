import { describe, expect, it } from 'vitest';
import {
  convertCase,
  decodeUrl,
  dedupeLines,
  encodeUrl,
  formatJson,
  minifyJson,
  textStats,
} from '../../src/modules/text-tools/textUtils';

// src/test — text toolbox helpers.

describe('formatJson / minifyJson', () => {
  it('pretty-prints valid JSON', () => {
    const result = formatJson('{"a":1,"b":[2,3]}');
    expect(result.ok).toBe(true);
    expect(result.value).toContain('\n');
    expect(JSON.parse(result.value)).toEqual({ a: 1, b: [2, 3] });
  });

  it('minifies valid JSON', () => {
    const result = minifyJson('{ "a": 1 }');
    expect(result.ok).toBe(true);
    expect(result.value).toBe('{"a":1}');
  });

  it('reports invalid JSON without throwing', () => {
    const result = formatJson('{oops}');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

describe('URL encode / decode', () => {
  it('round-trips a query value', () => {
    const encoded = encodeUrl('你好 world&x=1');
    expect(encoded.ok).toBe(true);
    const decoded = decodeUrl(encoded.value);
    expect(decoded.ok).toBe(true);
    expect(decoded.value).toBe('你好 world&x=1');
  });

  it('reports malformed percent escapes', () => {
    const result = decodeUrl('%E0%A4%A');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

describe('convertCase', () => {
  it('handles upper, lower and title case', () => {
    expect(convertCase('hello World 你好', 'upper')).toBe('HELLO WORLD 你好');
    expect(convertCase('HELLO World', 'lower')).toBe('hello world');
    expect(convertCase('hello world', 'title')).toBe('Hello World');
  });
});

describe('dedupeLines', () => {
  it('keeps first occurrence and trims blanks', () => {
    expect(dedupeLines('a\n b \na\n\nc')).toBe('a\nb\nc');
  });

  it('sorts when requested', () => {
    expect(dedupeLines('c\na\nb\na', { sort: true })).toBe('a\nb\nc');
  });
});

describe('textStats', () => {
  it('counts CJK and latin words separately', () => {
    const stats = textStats('你好 world\n第二行');
    expect(stats.cjk).toBe(5);
    expect(stats.words).toBe(6);
    expect(stats.lines).toBe(2);
    expect(stats.chars).toBe(12);
  });
});
