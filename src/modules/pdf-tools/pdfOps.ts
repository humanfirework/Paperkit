// src/modules/pdf-tools/pdfOps.ts
// Client-side PDF operations built on pdf-lib. These run in both the desktop
// webview and the browser preview, so the PDF toolkit no longer depends on
// the native sidecar (or on a working save/open dialog) to function.

import { PDFDocument, type PDFImage } from 'pdf-lib';

export interface PageRange {
  /** 1-based, inclusive. */
  from: number;
  /** 1-based, inclusive. */
  to: number;
}

/** Parse "1-3,5,7-9" → [{from:1,to:3},{from:5,to:5},{from:7,to:9}]. */
export function parsePageRanges(text: string): PageRange[] | null {
  const parts = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const ranges: PageRange[] = [];
  for (const part of parts) {
    const single = /^(\d+)$/.exec(part);
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (single) {
      const page = Number(single[1]);
      if (page < 1) return null;
      ranges.push({ from: page, to: page });
    } else if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (from < 1 || to < from) return null;
      ranges.push({ from, to });
    } else {
      return null;
    }
  }
  return ranges;
}

/** Expand ranges into 0-based page indices, clamped to the document. */
export function rangesToIndices(
  ranges: PageRange[],
  pageCount: number,
): number[] {
  const indices: number[] = [];
  const seen = new Set<number>();
  for (const range of ranges) {
    for (let page = range.from; page <= range.to; page += 1) {
      const index = page - 1;
      if (index < 0 || index >= pageCount || seen.has(index)) continue;
      seen.add(index);
      indices.push(index);
    }
  }
  return indices;
}

const readBytes = async (file: File): Promise<ArrayBuffer> => {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(reader.error ?? new Error('Could not read file'));
    reader.readAsArrayBuffer(file);
  });
};

const load = async (file: File): Promise<PDFDocument> =>
  PDFDocument.load(await readBytes(file), { ignoreEncryption: true });

/** Merge PDFs in the given order into one document. */
export async function mergePdfs(files: File[]): Promise<Uint8Array> {
  if (files.length === 0) throw new Error('No PDF files to merge');
  const out = await PDFDocument.create();
  for (const file of files) {
    const src = await load(file);
    const pages = await out.copyPages(src, src.getPageIndices());
    for (const page of pages) out.addPage(page);
  }
  return out.save();
}

/** Keep only the pages covered by `ranges`, preserving their order. */
export async function extractPages(
  file: File,
  ranges: PageRange[],
): Promise<Uint8Array> {
  const src = await load(file);
  const indices = rangesToIndices(ranges, src.getPageCount());
  if (indices.length === 0) throw new Error('Page range selects no pages');
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  for (const page of pages) out.addPage(page);
  return out.save();
}

/** Re-save a PDF with object streams — a conservative size reduction. */
export async function compressPdf(file: File): Promise<Uint8Array> {
  const src = await load(file);
  return src.save({ useObjectStreams: true });
}

const embedImage = async (
  doc: PDFDocument,
  file: File,
): Promise<PDFImage> => {
  const bytes = await readBytes(file);
  if (file.type === 'image/png' || /\.png$/i.test(file.name)) {
    return doc.embedPng(bytes);
  }
  return doc.embedJpg(bytes);
};

/** Place each image on its own page, sized to the image. */
export async function imagesToPdf(files: File[]): Promise<Uint8Array> {
  if (files.length === 0) throw new Error('No images to convert');
  const out = await PDFDocument.create();
  for (const file of files) {
    const image = await embedImage(out, file);
    const page = out.addPage([image.width, image.height]);
    page.drawImage(image, {
      x: 0,
      y: 0,
      width: image.width,
      height: image.height,
    });
  }
  return out.save();
}

/** Wrap PDF bytes in a Blob for saveBlob / download. */
export function pdfBlob(bytes: Uint8Array): Blob {
  return new Blob([new Uint8Array(bytes).buffer], {
    type: 'application/pdf',
  });
}
