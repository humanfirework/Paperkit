import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Paragraph } from 'docx';
import { joinText, linesToMarkdown, type TextLine } from './pdfText';

export { joinText, linesToMarkdown } from './pdfText';
export type { TextLine } from './pdfText';

// src/modules/pdf-tools/pdfConvert.ts
// Browser-side PDF processing shared by the three PDF→* modules.
//
// Text extraction and page rendering both happen in the webview with
// pdf.js; writer libraries are loaded on demand so a PDF→Images run never
// downloads docx/xlsx.

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfConvertMode = 'word' | 'excel' | 'images' | 'markdown';

export interface PdfProgress {
  page: number;
  total: number;
}

export interface PdfConvertResult {
  blob: Blob;
  fileName: string;
  pages: number;
}

interface RawItem {
  str: string;
  x: number;
  y: number;
  w: number;
}

const baseName = (name: string): string =>
  name.replace(/\.pdf$/i, '') || 'document';

/** Group pdf.js text items into visual lines (top → bottom). */
async function extractLines(
  doc: pdfjs.PDFDocumentProxy,
  pageNumber: number,
): Promise<TextLine[]> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  const items: RawItem[] = [];

  for (const item of content.items) {
    if (!('str' in item)) continue;
    const str = item.str;
    if (!str || !str.trim()) continue;
    items.push({
      str,
      x: item.transform[4],
      y: item.transform[5],
      w: item.width ?? 0,
    });
  }

  // Bucket by baseline. PDF y grows upward, so sort descending.
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: RawItem[][] = [];
  const TOL = 3;
  for (const it of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - it.y) <= TOL) row.push(it);
    else rows.push([it]);
  }

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let current = '';
    let prevEnd = Number.NEGATIVE_INFINITY;
    for (const it of row) {
      // A gap > 12pt starts a new cell (rough table detection).
      if (current && it.x - prevEnd > 12) {
        cells.push(current.trim());
        current = '';
      }
      current = current ? joinText(current, it.str) : it.str;
      prevEnd = it.x + it.w;
    }
    if (current.trim()) cells.push(current.trim());
    return { text: cells.join('  '), cells };
  });
}

async function buildDocx(
  doc: pdfjs.PDFDocumentProxy,
  onProgress: (p: PdfProgress) => void,
): Promise<PdfConvertResult> {
  const { Document, Packer, Paragraph, TextRun } = await import('docx');
  const children: Paragraph[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const lines = await extractLines(doc, i);
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: `第 ${i} 页 / Page ${i}`, bold: true, size: 20 }),
        ],
        spacing: { before: i === 1 ? 0 : 240, after: 120 },
      }),
    );
    for (const line of lines) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: line.text, size: 22 })],
          spacing: { after: 60 },
        }),
      );
    }
    onProgress({ page: i, total: doc.numPages });
  }

  const docx = new Document({
    creator: 'Paperkit',
    title: 'Paperkit PDF export',
    sections: [{ properties: {}, children }],
  });
  const blob = await Packer.toBlob(docx);
  return { blob, fileName: '', pages: doc.numPages };
}

async function buildXlsx(
  doc: pdfjs.PDFDocumentProxy,
  onProgress: (p: PdfProgress) => void,
): Promise<PdfConvertResult> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (let i = 1; i <= doc.numPages; i++) {
    const lines = await extractLines(doc, i);
    const aoa: string[][] = lines.map((l) => l.cells);
    const ws = XLSX.utils.aoa_to_sheet(aoa.length ? aoa : [['']]);
    ws['!cols'] = Array.from({ length: 8 }, (_, c) => {
      const max = aoa.reduce((m, row) => Math.max(m, (row[c] ?? '').length), 8);
      return { wch: Math.min(60, Math.max(10, max + 2)) };
    });
    XLSX.utils.book_append_sheet(wb, ws, `Page ${i}`);
    onProgress({ page: i, total: doc.numPages });
  }
  const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return {
    blob: new Blob([data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName: '',
    pages: doc.numPages,
  };
}

async function buildMarkdown(
  doc: pdfjs.PDFDocumentProxy,
  onProgress: (p: PdfProgress) => void,
): Promise<PdfConvertResult> {
  const parts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const lines = await extractLines(doc, i);
    parts.push(`## 第 ${i} 页 · Page ${i}`);
    parts.push('');
    const md = linesToMarkdown(lines);
    if (md) parts.push(md);
    parts.push('');
    onProgress({ page: i, total: doc.numPages });
  }
  const blob = new Blob([parts.join('\n')], {
    type: 'text/markdown;charset=utf-8',
  });
  return { blob, fileName: '', pages: doc.numPages };
}

async function buildImages(
  doc: pdfjs.PDFDocumentProxy,
  scale: number,
  onProgress: (p: PdfProgress) => void,
): Promise<PdfConvertResult> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))),
        'image/png',
      );
    });
    zip.file(`page-${String(i).padStart(3, '0')}.png`, blob);
    page.cleanup();
    onProgress({ page: i, total: doc.numPages });
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, fileName: '', pages: doc.numPages };
}

/** Convert a PDF File into a Word / Excel / PNG-zip blob. */
export async function convertPdf(
  file: File,
  mode: PdfConvertMode,
  options: { scale?: number } = {},
  onProgress: (p: PdfProgress) => void = () => {},
): Promise<PdfConvertResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: bytes }).promise;
  try {
    const base = baseName(file.name);
    let result: PdfConvertResult;
    if (mode === 'word') result = await buildDocx(doc, onProgress);
    else if (mode === 'excel') result = await buildXlsx(doc, onProgress);
    else if (mode === 'markdown') result = await buildMarkdown(doc, onProgress);
    else result = await buildImages(doc, options.scale ?? 2, onProgress);

    const ext =
      mode === 'word'
        ? 'docx'
        : mode === 'excel'
          ? 'xlsx'
          : mode === 'markdown'
            ? 'md'
            : 'zip';
    result.fileName = `${base}.${ext}`;
    return result;
  } finally {
    await doc.destroy();
  }
}
