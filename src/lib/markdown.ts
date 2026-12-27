// src/lib/markdown.ts
// Small dependency-free Markdown helpers used to move AI output into the
// Docs (rich text) and Sheets (grid) modules. Only the subset the assistant
// actually produces is supported: headings, lists, quotes, code fences,
// tables, bold/italic/strike/code and links.

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const inline = (text: string): string => {
  let out = escapeHtml(text);
  // Code spans first: markdown inside `code` should stay literal.
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^A-Za-z0-9_])_([^_\n]+)_/g, '$1<em>$2</em>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  out = out.replace(
    /\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
    '<a href="$2">$1</a>',
  );
  return out;
};

const splitRow = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());

const isSeparator = (line: string): boolean => {
  if (!line.includes('|')) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
};

const isTableStart = (lines: string[], index: number): boolean =>
  lines[index].includes('|') &&
  index + 1 < lines.length &&
  isSeparator(lines[index + 1]);

const isBlockStart = (lines: string[], index: number): boolean => {
  const line = lines[index];
  if (!line.trim()) return false;
  return (
    /^\s*```/.test(line) ||
    /^(#{1,6})\s+/.test(line) ||
    /^\s*>\s?/.test(line) ||
    /^\s*[-*+]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^\s*(---+|\*\*\*+|___+)\s*$/.test(line) ||
    isTableStart(lines, index)
  );
};

const tableHtml = (header: string[], body: string[][]): string => {
  const th = header.map((cell) => `<th>${inline(cell)}</th>`).join('');
  const rows = body
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<table><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table>`;
};

/** Convert the assistant's Markdown into HTML the Docs editor can hold. */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let i = 0;

  const closeList = () => {
    if (list) {
      html.push(`</${list}>`);
      list = null;
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*```/.test(line)) {
      closeList();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence
      html.push(
        `<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`,
      );
      continue;
    }

    if (!line.trim()) {
      closeList();
      i += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = Math.min(3, heading[1].length);
      html.push(`<h${level}>${inline(heading[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
      closeList();
      html.push('<hr />');
      i += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      closeList();
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      html.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
      continue;
    }

    if (isTableStart(lines, i)) {
      closeList();
      const header = splitRow(lines[i]);
      let j = i + 2;
      const body: string[][] = [];
      while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
        body.push(splitRow(lines[j]));
        j += 1;
      }
      html.push(tableHtml(header, body));
      i = j;
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      const kind: 'ul' | 'ol' = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        html.push(`<${kind}>`);
        list = kind;
      }
      html.push(`<li>${inline((bullet ?? numbered)![1])}</li>`);
      i += 1;
      continue;
    }

    closeList();
    const paragraph: string[] = [line.trim()];
    i += 1;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    html.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }

  closeList();
  return html.join('\n');
}

/** Pull the first Markdown table out of a reply, or null when there is none. */
export function extractMarkdownTable(text: string): string[][] | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (!isTableStart(lines, i)) continue;
    const rows: string[][] = [splitRow(lines[i])];
    let j = i + 2;
    while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
      rows.push(splitRow(lines[j]));
      j += 1;
    }
    return rows;
  }
  return null;
}
