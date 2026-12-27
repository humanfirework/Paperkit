// src/modules/pdf-tools/pdfText.ts
// Pure text helpers shared by the PDF → * converters. Kept free of pdfjs /
// DOM imports so they can be unit-tested directly.

export interface TextLine {
  text: string;
  cells: string[];
}

/** Join two fragments without inserting spaces between CJK glyphs. */
export function joinText(left: string, right: string): string {
  const a = left[left.length - 1] ?? '';
  const b = right[0] ?? '';
  // Never put a space before closing / trailing punctuation.
  if (/^[,.;:!?)\]]/.test(b)) return left + right;
  const latin = /[A-Za-z0-9,.;:!?)\]]/;
  if (latin.test(a) && latin.test(b)) return `${left} ${right}`;
  return left + right;
}

/**
 * Render extracted lines of one page as Markdown. Uniform multi-cell rows are
 * turned into a real Markdown table; free-form lines become paragraphs.
 */
export function linesToMarkdown(lines: TextLine[]): string {
  if (lines.length === 0) return '';
  const colCount = lines[0].cells.length;
  const tableLike =
    colCount >= 2 &&
    lines.length >= 2 &&
    lines.every((l) => l.cells.length === colCount);
  if (tableLike) {
    const esc = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const header = `| ${lines[0].cells.map(esc).join(' | ')} |`;
    const sep = `| ${lines[0].cells.map(() => '---').join(' | ')} |`;
    const body = lines
      .slice(1)
      .map((l) => `| ${l.cells.map(esc).join(' | ')} |`);
    return [header, sep, ...body].join('\n');
  }
  return lines
    .map((l) => l.text.trim())
    .filter((t) => t.length > 0)
    .join('\n');
}