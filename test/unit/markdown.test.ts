import { beforeEach, describe, expect, it } from 'vitest';
import {
  extractMarkdownTable,
  markdownToHtml,
} from '../../src/lib/markdown';
import { sendHandoff, takeHandoff } from '../../src/lib/handoff';

// src/test — AI reply → Docs/Sheets handoff helpers.

describe('markdownToHtml', () => {
  it('renders headings, bold text and links', () => {
    const html = markdownToHtml(
      '# 标题\n\n这是 **重点**，参考 [文档](https://example.com)。',
    );
    expect(html).toContain('<h1>标题</h1>');
    expect(html).toContain('<strong>重点</strong>');
    expect(html).toContain('<a href="https://example.com">文档</a>');
  });

  it('renders lists and tables', () => {
    const html = markdownToHtml(
      '- 第一项\n- 第二项\n\n| 名称 | 数量 |\n| --- | --- |\n| 苹果 | 3 |\n| 梨 | 5 |',
    );
    expect(html).toContain('<ul>');
    expect(html).toContain('<li>第一项</li>');
    expect(html).toContain('<table><thead><tr><th>名称</th><th>数量</th></tr></thead>');
    expect(html).toContain('<td>苹果</td>');
  });

  it('escapes raw HTML instead of injecting it', () => {
    const html = markdownToHtml('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('keeps code fences literal', () => {
    const html = markdownToHtml('```ts\nconst a = **1**;\n```');
    expect(html).toContain('<pre><code>const a = **1**;</code></pre>');
    expect(html).not.toContain('<strong>');
  });
});

describe('extractMarkdownTable', () => {
  it('returns header and body rows', () => {
    expect(
      extractMarkdownTable('说明\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n'),
    ).toEqual([
      ['A', 'B'],
      ['1', '2'],
    ]);
  });

  it('returns null when the reply has no table', () => {
    expect(extractMarkdownTable('只有一段普通回答。')).toBeNull();
  });
});

describe('handoff channel', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('delivers a payload once to the matching module', () => {
    expect(sendHandoff({ kind: 'sheets', rows: [['x']] })).toBe(true);
    expect(takeHandoff('docs')).toBeNull();
    expect(takeHandoff('sheets')).toEqual({ kind: 'sheets', rows: [['x']] });
    expect(takeHandoff('sheets')).toBeNull();
  });
});
