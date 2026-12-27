import { describe, expect, it } from 'vitest';
import {
  exportDocx,
  exportHtml,
  importDocx,
  importText,
} from '../../src/modules/docs/docsIO';

// src/test — Docs import/export round-trip. Exports a small document and
// re-imports it with mammoth; this proves both writers are wired correctly
// and that the sanitiser does not destroy normal content.

const root = (html: string): HTMLElement => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

describe('docs export/import', () => {
  it('exports a non-empty docx and re-imports its text', async () => {
    const el = root(
      '<h1>季度总结</h1><p>Hello <strong>World</strong></p><ul><li>第一项</li></ul>',
    );
    const blob = await exportDocx(el, '季度总结');
    expect(blob.size).toBeGreaterThan(1000);

    const file = new File([blob], 'summary.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    const html = await importDocx(file);
    expect(html).toContain('季度总结');
    expect(html).toContain('Hello');
    expect(html).toContain('第一项');
  });

  it('round-trips a table as a real Word table', async () => {
    const blob = await exportDocx(
      root(
        '<table><thead><tr><th>名称</th><th>数量</th></tr></thead><tbody><tr><td>苹果</td><td>3</td></tr></tbody></table>',
      ),
      '表格',
    );
    const html = await importDocx(
      new File([blob], 'table.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
    );
    expect(html).toContain('<table');
    expect(html).toContain('名称');
    expect(html).toContain('苹果');
  });

  it('wraps plain text into paragraphs', () => {
    const html = importText('第一段\n\n第二段');
    expect(html).toContain('<p>第一段</p>');
    expect(html).toContain('<p>第二段</p>');
  });

  it('builds a standalone HTML document', () => {
    const blob = exportHtml(root('<p>正文</p>'), '标题');
    expect(blob.type).toContain('text/html');
    expect(blob.size).toBeGreaterThan(100);
  });
});
