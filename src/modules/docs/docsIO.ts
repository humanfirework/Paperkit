import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import mammoth from 'mammoth';
import { htmlToBlocks, sanitizeHtml, type DocRun } from './docModel';

// src/modules/docs/docsIO.ts
// Import (.docx → HTML) and export (HTML → .docx / .html) for the Docs
// module. Writer libraries are already part of the PDF toolchain, so this
// adds no heavy dependency beyond mammoth for import.

const runToText = (run: DocRun): TextRun =>
  new TextRun({
    text: run.text,
    bold: run.bold,
    italics: run.italic,
    underline: run.underline ? { type: 'single' } : undefined,
    strike: run.strike,
    font: run.code ? 'Consolas' : undefined,
  });

export async function exportDocx(
  root: HTMLElement,
  title: string,
): Promise<Blob> {
  const blocks = htmlToBlocks(root);
  const children: (Paragraph | Table)[] = [];
  let numberIndex = 0;

  for (const block of blocks) {
    if (block.type !== 'number') numberIndex = 0;
    switch (block.type) {
      case 'heading': {
        const level =
          block.level === 1
            ? HeadingLevel.HEADING_1
            : block.level === 2
              ? HeadingLevel.HEADING_2
              : HeadingLevel.HEADING_3;
        children.push(new Paragraph({ heading: level, children: block.runs.map(runToText) }));
        break;
      }
      case 'paragraph':
        children.push(new Paragraph({ children: block.runs.map(runToText), spacing: { after: 120 } }));
        break;
      case 'bullet':
        children.push(
          new Paragraph({ bullet: { level: 0 }, children: block.runs.map(runToText) }),
        );
        break;
      case 'number':
        numberIndex += 1;
        children.push(
          new Paragraph({
            children: [new TextRun({ text: `${numberIndex}. ` }), ...block.runs.map(runToText)],
            indent: { left: 360 },
          }),
        );
        break;
      case 'quote':
        children.push(
          new Paragraph({
            children: block.runs.map(
              (r) => new TextRun({ text: r.text, italics: true, bold: r.bold }),
            ),
            indent: { left: 720 },
            spacing: { after: 120 },
          }),
        );
        break;
      case 'code':
        children.push(
          new Paragraph({
            children: [new TextRun({ text: block.text, font: 'Consolas', size: 20 })],
            spacing: { after: 120 },
          }),
        );
        break;
      case 'table':
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: block.rows.map(
              (row) =>
                new TableRow({
                  children: row.map(
                    (cell) =>
                      new TableCell({
                        children: [
                          new Paragraph({ children: cell.map(runToText) }),
                        ],
                      }),
                  ),
                }),
            ),
          }),
        );
        break;
    }
  }

  const doc = new Document({
    creator: 'Paperkit',
    title: title || 'Document',
    sections: [{ properties: {}, children }],
  });
  return Packer.toBlob(doc);
}

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Build a standalone HTML file from the editor content. */
export function exportHtml(root: HTMLElement, title: string): Blob {
  const body = root.innerHTML;
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title || 'Document')}</title>
<style>
  body { max-width: 760px; margin: 48px auto; padding: 0 24px; color: #1a1a17;
         font-family: "MiSans VF", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
         font-size: 15px; line-height: 1.8; }
  h1 { font-size: 28px; } h2 { font-size: 22px; } h3 { font-size: 18px; }
  blockquote { margin: 16px 0; padding-left: 16px; border-left: 3px solid #d2d2cb; color: #63635c; }
  pre { background: #f1f1ee; padding: 12px 16px; border-radius: 8px; overflow: auto; }
  code { font-family: Consolas, monospace; font-size: 13px; }
  table { border-collapse: collapse; width: 100%; }
  td, th { border: 1px solid #e5e5df; padding: 6px 8px; }
  img { max-width: 100%; }
</style>
</head>
<body>${body}</body>
</html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}

/** Convert a .docx file into sanitised HTML. */
export async function importDocx(file: File): Promise<string> {
  const arrayBuffer = await readArrayBuffer(file);
  // Vite resolves mammoth's browser build (arrayBuffer). The Node build used
  // by unit tests / SSR reads `buffer` instead — supply both when possible.
  const options: Record<string, unknown> = { arrayBuffer };
  const NodeBuffer = (globalThis as { Buffer?: { from(b: ArrayBuffer): Uint8Array } })
    .Buffer;
  if (NodeBuffer) options.buffer = NodeBuffer.from(arrayBuffer);
  const result = await mammoth.convertToHtml(
    options as unknown as Parameters<typeof mammoth.convertToHtml>[0],
  );
  return sanitizeHtml(result.value);
}

/** Blob.arrayBuffer() is missing in some older WebViews (and jsdom). */
function readArrayBuffer(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(reader.error ?? new Error('Could not read file'));
    reader.readAsArrayBuffer(file);
  });
}

/** Plain text / Markdown-ish files: keep line breaks as paragraphs. */
export function importText(text: string): string {
  return sanitizeHtml(
    text
      .split(/\n{2,}/)
      .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
      .join(''),
  );
}
