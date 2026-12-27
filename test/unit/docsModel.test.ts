import { describe, expect, it } from 'vitest';
import { htmlToBlocks, sanitizeHtml } from '../../src/modules/docs/docModel';

// src/test — Docs document model. These pin the HTML → block conversion that
// the DOCX exporter relies on, plus the sanitiser used for pasted/imported
// content.

const root = (html: string): HTMLElement => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

describe('htmlToBlocks', () => {
  it('maps headings, paragraphs and inline styles', () => {
    const blocks = htmlToBlocks(
      root(
        '<h1>标题</h1><p>普通 <strong>加粗</strong> 与 <em>斜体</em></p>',
      ),
    );
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 });
    const para = blocks[1];
    expect(para.type).toBe('paragraph');
    if (para.type === 'paragraph') {
      expect(para.runs.map((r) => r.text).join('')).toContain('加粗');
      expect(para.runs.some((r) => r.bold)).toBe(true);
      expect(para.runs.some((r) => r.italic)).toBe(true);
    }
  });

  it('maps lists, quotes and code blocks', () => {
    const blocks = htmlToBlocks(
      root(
        '<ul><li>一</li><li>二</li></ul><ol><li>甲</li></ol><blockquote>引用</blockquote><pre><code>const a = 1;</code></pre>',
      ),
    );
    expect(blocks.filter((b) => b.type === 'bullet')).toHaveLength(2);
    expect(blocks.filter((b) => b.type === 'number')).toHaveLength(1);
    expect(blocks.filter((b) => b.type === 'quote')).toHaveLength(1);
    const code = blocks.find((b) => b.type === 'code');
    expect(code).toMatchObject({ type: 'code', text: 'const a = 1;' });
  });

  it('keeps tables as native table blocks', () => {
    const blocks = htmlToBlocks(
      root(
        '<table><tr><td>A</td><td><strong>B</strong></td></tr><tr><td>C</td><td>D</td></tr></table>',
      ),
    );
    expect(blocks).toHaveLength(1);
    const table = blocks[0];
    expect(table.type).toBe('table');
    if (table.type === 'table') {
      expect(table.rows).toHaveLength(2);
      expect(table.rows[0][0]).toEqual([{ text: 'A' }]);
      expect(table.rows[0][1][0]).toMatchObject({ text: 'B', bold: true });
    }
  });

  it('skips empty blocks', () => {
    expect(htmlToBlocks(root('<p> </p><p><br></p>'))).toHaveLength(0);
  });
});

describe('sanitizeHtml', () => {
  it('removes scripts and event handlers', () => {
    const out = sanitizeHtml(
      '<p onclick="alert(1)">hello<script>alert(2)</script><img src="x" onerror="alert(3)"></p>',
    );
    expect(out).not.toContain('<script');
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('onerror');
    expect(out).toContain('hello');
  });

  it('strips javascript: URLs but keeps https links', () => {
    const out = sanitizeHtml(
      '<a href="javascript:alert(1)">bad</a><a href="https://example.com">ok</a>',
    );
    expect(out).not.toContain('javascript:');
    expect(out).toContain('https://example.com');
  });
});
