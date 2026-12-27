import { describe, it, expect } from 'vitest';
import { fuzzyMatch, matchCommand } from '../../src/command-palette/fuzzyMatch';

// test/unit/fuzzyMatch.test.ts
// Pure-function tests for the subsequence fuzzy matcher. Covers case
// insensitivity, the empty-query fast path, non-matches, and the consecutive
// bonus scoring rule.

describe('fuzzyMatch', () => {
  it('matches "mp3" against "MP3 转码" (case-insensitive substring)', () => {
    const r = fuzzyMatch('mp3', 'MP3 转码');
    expect(r.matched).toBe(true);
    expect(r.score).toBeGreaterThan(0);
  });

  it('does NOT match "img" against pure-Chinese "图片转换" (no Latin chars)', () => {
    // fuzzyMatch is a string subsequence matcher — it has no pinyin awareness,
    // so an English query against a pure-Chinese target cannot match.
    const r = fuzzyMatch('img', '图片转换');
    expect(r.matched).toBe(false);
  });

  it('matches "img" against a target containing the "img" substring', () => {
    const r = fuzzyMatch('img', 'image converter');
    expect(r.matched).toBe(true);
    expect(r.score).toBeGreaterThan(0);
  });

  it('matches everything when the query is empty', () => {
    expect(fuzzyMatch('', '图片转换').matched).toBe(true);
    expect(fuzzyMatch('   ', '图片转换').matched).toBe(true);
    expect(fuzzyMatch('', '').matched).toBe(true);
  });

  it('returns matched:false when the target lacks required chars', () => {
    expect(fuzzyMatch('xyz', '图片转换').matched).toBe(false);
    expect(fuzzyMatch('mp3', '图片转换').matched).toBe(false);
  });

  it('scores consecutive matches higher than scattered matches', () => {
    // "mp3" as a contiguous substring of "mp3 file" → fast-path substring bonus.
    const contiguous = fuzzyMatch('mp3', 'mp3 file').score;
    // "m...p...3" scattered across "m a p 3" — subsequence walk, no substring bonus.
    const scattered = fuzzyMatch('mp3', 'm a p 3').score;
    expect(contiguous).toBeGreaterThan(scattered);
  });

  it('rewards word-boundary matches over mid-word matches', () => {
    // "convert" at the start of "convert image" vs. mid-word in "reconvert".
    const boundary = fuzzyMatch('convert', 'convert image').score;
    const midword = fuzzyMatch('convert', 'reconvert').score;
    expect(boundary).toBeGreaterThan(midword);
  });
});

describe('matchCommand keywords', () => {
  it('matches tag keywords that are absent from label and hint', () => {
    const r = matchCommand('qrcode', '二维码工具', '生成与解析二维码', ['qr', 'qrcode']);
    expect(r.matched).toBe(true);
    expect(r.score).toBeGreaterThan(0);
  });

  it('does not match when no keyword matches either', () => {
    const r = matchCommand('qrcode', '二维码工具', '生成与解析二维码', ['qr']);
    expect(r.matched).toBe(false);
  });

  it('scores a label match higher than a keyword-only match', () => {
    const label = matchCommand('zip', 'zip 归档', '解压', ['zip']);
    const keywordOnly = matchCommand('zip', '归档压缩', '解压文件', ['zip']);
    expect(label.matched && keywordOnly.matched).toBe(true);
    expect(label.score).toBeGreaterThan(keywordOnly.score);
  });
});
