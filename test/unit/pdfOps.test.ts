import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  extractPages,
  mergePdfs,
  parsePageRanges,
  rangesToIndices,
} from '../../src/modules/pdf-tools/pdfOps';

// src/test — client-side PDF operations (pdf-lib).

const makePdf = async (pages: number, name: string): Promise<File> => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) {
    doc.addPage([100 + i, 100]);
  }
  const bytes = await doc.save();
  return new File([new Uint8Array(bytes).buffer], name, {
    type: 'application/pdf',
  });
};

describe('parsePageRanges', () => {
  it('parses singles and ranges', () => {
    expect(parsePageRanges('1-3, 5,7-9')).toEqual([
      { from: 1, to: 3 },
      { from: 5, to: 5 },
      { from: 7, to: 9 },
    ]);
  });

  it('rejects malformed or reversed ranges', () => {
    expect(parsePageRanges('')).toBeNull();
    expect(parsePageRanges('0-2')).toBeNull();
    expect(parsePageRanges('5-2')).toBeNull();
    expect(parsePageRanges('a-b')).toBeNull();
  });
});

describe('rangesToIndices', () => {
  it('clamps to the document and removes duplicates', () => {
    expect(rangesToIndices([{ from: 1, to: 2 }, { from: 2, to: 9 }], 3)).toEqual(
      [0, 1, 2],
    );
  });
});

describe('pdfOps', () => {
  it('merges PDFs in order', async () => {
    const merged = await mergePdfs([
      await makePdf(2, 'a.pdf'),
      await makePdf(1, 'b.pdf'),
    ]);
    const doc = await PDFDocument.load(merged);
    expect(doc.getPageCount()).toBe(3);
  });

  it('extracts the selected page range', async () => {
    const bytes = await extractPages(await makePdf(4, 'c.pdf'), [
      { from: 2, to: 3 },
    ]);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
  });
});
