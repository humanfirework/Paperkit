// src/modules/docs/docModel.ts
// HTML ⇄ document model for the lightweight Docs module.
//
// The editor is a contenteditable surface; this module turns its DOM into a
// small block/run model that the DOCX writer consumes. Keeping the model
// separate makes export testable without touching the DOM at runtime.

export interface DocRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
}

export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3; runs: DocRun[] }
  | { type: 'paragraph'; runs: DocRun[] }
  | { type: 'bullet'; runs: DocRun[] }
  | { type: 'number'; runs: DocRun[] }
  | { type: 'quote'; runs: DocRun[] }
  | { type: 'code'; text: string }
  | { type: 'table'; rows: DocRun[][][] };

interface InlineStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
}

const INLINE_TAGS = new Set([
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'CODE', 'A', 'SPAN', 'MARK', 'SUP', 'SUB', 'FONT',
]);

const BLOCK_TAGS = new Set([
  'P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'FIGURE', 'FIGCAPTION',
]);

const headingLevel = (tag: string): 1 | 2 | 3 | null => {
  if (tag === 'H1') return 1;
  if (tag === 'H2') return 2;
  if (tag === 'H3' || tag === 'H4') return 3;
  return null;
};

function styleFor(tag: string, base: InlineStyle): InlineStyle {
  const next: InlineStyle = { ...base };
  if (tag === 'STRONG' || tag === 'B') next.bold = true;
  if (tag === 'EM' || tag === 'I') next.italic = true;
  if (tag === 'U') next.underline = true;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') next.strike = true;
  if (tag === 'CODE') next.code = true;
  return next;
}

function walkInline(node: Node, style: InlineStyle, out: DocRun[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (!text) return;
    out.push({ text, ...style });
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  if (el.tagName === 'BR') {
    out.push({ text: '\n' });
    return;
  }
  const next = INLINE_TAGS.has(el.tagName) ? styleFor(el.tagName, style) : style;
  for (const child of Array.from(el.childNodes)) walkInline(child, next, out);
}

function inlineRuns(el: Element): DocRun[] {
  const runs: DocRun[] = [];
  for (const child of Array.from(el.childNodes)) walkInline(child, {}, runs);
  return runs;
}

const runsText = (runs: DocRun[]): string =>
  runs.map((r) => r.text).join('').trim();

function pushBlock(out: DocBlock[], block: DocBlock, runs?: DocRun[]): void {
  if (block.type === 'code') {
    if (block.text.trim()) out.push(block);
    return;
  }
  if (block.type === 'table') {
    if (block.rows.length > 0) out.push(block);
    return;
  }
  if (runs && runsText(runs)) out.push(block);
}

/** Convert an editor root into a flat block list. */
export function htmlToBlocks(root: HTMLElement): DocBlock[] {
  const blocks: DocBlock[] = [];

  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (text.trim()) {
        const runs = [{ text }];
        pushBlock(blocks, { type: 'paragraph', runs }, runs);
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;

    const level = headingLevel(tag);
    if (level) {
      const runs = inlineRuns(el);
      pushBlock(blocks, { type: 'heading', level, runs }, runs);
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      for (const li of Array.from(el.children)) {
        if (li.tagName !== 'LI') continue;
        const runs = inlineRuns(li);
        pushBlock(
          blocks,
          { type: tag === 'UL' ? 'bullet' : 'number', runs },
          runs,
        );
      }
      return;
    }
    if (tag === 'BLOCKQUOTE') {
      const runs = inlineRuns(el);
      pushBlock(blocks, { type: 'quote', runs }, runs);
      return;
    }
    if (tag === 'PRE') {
      blocks.push({ type: 'code', text: el.textContent ?? '' });
      return;
    }
    if (tag === 'TABLE') {
      const rows: DocRun[][][] = [];
      for (const row of Array.from(el.querySelectorAll('tr'))) {
        const cells = Array.from(row.querySelectorAll('td,th')).map((c) =>
          inlineRuns(c),
        );
        if (cells.length) rows.push(cells);
      }
      if (rows.length) blocks.push({ type: 'table', rows });
      return;
    }
    if (BLOCK_TAGS.has(tag)) {
      const runs = inlineRuns(el);
      pushBlock(blocks, { type: 'paragraph', runs }, runs);
      return;
    }
    // Unknown wrapper (e.g. a custom div): descend.
    for (const child of Array.from(el.childNodes)) visit(child);
  };

  for (const child of Array.from(root.childNodes)) visit(child);
  return blocks;
}

const FORBIDDEN = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'BASE', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT',
]);

const ALLOWED_ATTRS: Record<string, string[]> = {
  A: ['href', 'title'],
  IMG: ['src', 'alt', 'width', 'height'],
  TD: ['colspan', 'rowspan'],
  TH: ['colspan', 'rowspan'],
};

const safeUrl = (value: string): boolean =>
  /^(https?:|mailto:|#|\/)/i.test(value) || value.startsWith('data:image/');

/** Strip scripts, event handlers and unsafe URLs from imported HTML. */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const clean = (el: Element): void => {
    for (const child of Array.from(el.children)) {
      if (FORBIDDEN.has(child.tagName)) {
        child.remove();
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const allowed = ALLOWED_ATTRS[child.tagName] ?? [];
        const name = attr.name.toLowerCase();
        if (!allowed.includes(name)) {
          child.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'src') && !safeUrl(attr.value)) {
          child.removeAttribute(attr.name);
        }
      }
      clean(child);
    }
  };

  clean(doc.body);
  return doc.body.innerHTML;
}
