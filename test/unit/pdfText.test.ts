import { describe, expect, it } from 'vitest';
import { joinText, linesToMarkdown } from '../../src/modules/pdf-tools/pdfText';

describe('joinText', () => {
  it('inserts a space between latin fragments but not between CJK glyphs', () => {
    expect(joinText('Hello', 'world')).toBe('Hello world');
    expect(joinText('Hello', ',')).toBe('Hello,');
    expect(joinText('中', '文')).toBe('中文');
    expect(joinText('中文', 'abc')).toBe('中文abc');
    expect(joinText('abc', '中文')).toBe('abc中文');
  });
});

describe('linesToMarkdown', () => {
  it('returns an empty string for no lines', () => {
    expect(linesToMarkdown([])).toBe('');
  });

  it('renders uniform multi-cell rows as a Markdown table', () => {
    const md = linesToMarkdown([
      { text: 'Name  Score', cells: ['Name', 'Score'] },
      { text: 'Alice  10', cells: ['Alice', '10'] },
      { text: 'Bob  20', cells: ['Bob', '20'] },
    ]);
    expect(md).toBe(
      ['| Name | Score |', '| --- | --- |', '| Alice | 10 |', '| Bob | 20 |'].join('\n'),
    );
  });

  it('escapes pipes and newlines inside table cells', () => {
    const md = linesToMarkdown([
      { text: 'A  B', cells: ['A|B', 'x'] },
      { text: '1  2', cells: ['1\n2', 'y'] },
    ]);
    expect(md).toContain('| A\\|B | x |');
    expect(md).toContain('| 1 2 | y |');
  });

  it('renders free-form lines as paragraphs and drops blank lines', () => {
    const md = linesToMarkdown([
      { text: 'First paragraph', cells: ['First paragraph'] },
      { text: '   ', cells: [] },
      { text: 'Second line', cells: ['Second line'] },
    ]);
    expect(md).toBe('First paragraph\nSecond line');
  });

  it('does not build a table from a single row', () => {
    const md = linesToMarkdown([{ text: 'only  one', cells: ['only', 'one'] }]);
    expect(md).toBe('only  one');
  });
});