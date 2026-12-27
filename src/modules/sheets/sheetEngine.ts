// src/modules/sheets/sheetEngine.ts
// Small spreadsheet engine: A1 references, ranges and a focused formula
// subset (SUM/AVERAGE/MIN/MAX/COUNT/IF/VLOOKUP + arithmetic/comparisons).
// No dependency on mathjs — this keeps the Sheets chunk small and makes the
// evaluation rules auditable.

export type CellValue = number | string;
export type CellError = '#ERR' | '#CYCLE' | '#DIV/0' | '#REF' | '#VALUE';

export interface SheetEval {
  values: (CellValue | CellError)[][];
}

class FormulaError extends Error {
  constructor(public code: CellError) {
    super(code);
  }
}

interface RangeValue {
  kind: 'range';
  rows: Value[][];
}

type Value = number | string | boolean | RangeValue;

const colToIndex = (letters: string): number => {
  let n = 0;
  for (const ch of letters.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
};

const indexToCol = (index: number): string => {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

export const cellLabel = (row: number, col: number): string =>
  `${indexToCol(col)}${row + 1}`;

const REF_RE = /^([A-Za-z]+)(\d+)$/;

const parseRef = (text: string): { row: number; col: number } | null => {
  const m = REF_RE.exec(text);
  if (!m) return null;
  const col = colToIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col < 0) return null;
  return { row, col };
};

const toNumber = (v: Value): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n) && v.trim() !== '') return n;
  }
  return 0;
};

const scalar = (v: Value): string | number | boolean => {
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') {
    return v;
  }
  const first = v.rows[0]?.[0];
  return typeof first === 'number' || typeof first === 'string' || typeof first === 'boolean'
    ? first
    : '';
};

const truthy = (v: Value): boolean => {
  const s = scalar(v);
  if (typeof s === 'boolean') return s;
  if (typeof s === 'number') return s !== 0;
  return s !== '' && s.toLowerCase() !== 'false';
};

const compare = (a: Value, b: Value, op: string): boolean => {
  const sa = scalar(a);
  const sb = scalar(b);
  const na = typeof sa === 'number' ? sa : Number(sa);
  const nb = typeof sb === 'number' ? sb : Number(sb);
  const numeric =
    typeof sa === 'number' ||
    typeof sb === 'number' ||
    (!Number.isNaN(na) && !Number.isNaN(nb) && sa !== '' && sb !== '');
  const x = numeric ? na : String(sa);
  const y = numeric ? nb : String(sb);
  switch (op) {
    case '=':
      return x === y;
    case '<>':
      return x !== y;
    case '<':
      return x < y;
    case '>':
      return x > y;
    case '<=':
      return x <= y;
    case '>=':
      return x >= y;
    default:
      return false;
  }
};

class Evaluator {
  private cache = new Map<string, CellValue | CellError>();
  private visiting = new Set<string>();

  constructor(private raw: string[][]) {}

  valueAt(row: number, col: number): CellValue | CellError {
    const key = `${row}:${col}`;
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    if (this.visiting.has(key)) throw new FormulaError('#CYCLE');
    const text = (this.raw[row]?.[col] ?? '').trim();
    if (!text.startsWith('=')) {
      this.cache.set(key, text);
      return text;
    }
    this.visiting.add(key);
    let result: CellValue | CellError;
    try {
      const parser = new FormulaParser(text.slice(1), this);
      const value = scalar(parser.parse());
      result =
        typeof value === 'number' && !Number.isFinite(value)
          ? '#ERR'
          : typeof value === 'boolean'
            ? value
              ? 'TRUE'
              : 'FALSE'
            : value;
    } catch (err) {
      result = err instanceof FormulaError ? err.code : '#ERR';
    } finally {
      this.visiting.delete(key);
    }
    this.cache.set(key, result);
    return result;
  }

  range(
    start: { row: number; col: number },
    end: { row: number; col: number },
  ): RangeValue {
    const rows: Value[][] = [];
    const r0 = Math.min(start.row, end.row);
    const r1 = Math.max(start.row, end.row);
    const c0 = Math.min(start.col, end.col);
    const c1 = Math.max(start.col, end.col);
    for (let r = r0; r <= r1; r++) {
      const line: Value[] = [];
      for (let c = c0; c <= c1; c++) line.push(this.valueAt(r, c));
      rows.push(line);
    }
    return { kind: 'range', rows };
  }

  numericArgs(args: Value[]): number[] {
    const out: number[] = [];
    const push = (v: Value) => {
      if (typeof v === 'number') out.push(v);
      else if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) {
        out.push(Number(v));
      }
    };
    for (const arg of args) {
      if (typeof arg === 'object' && arg?.kind === 'range') {
        for (const row of arg.rows) for (const cell of row) push(cell);
      } else {
        push(arg);
      }
    }
    return out;
  }
}

class FormulaParser {
  private pos = 0;
  private text: string;

  constructor(
    formula: string,
    private ev: Evaluator,
  ) {
    this.text = formula;
  }

  parse(): Value {
    const value = this.parseComparison();
    this.skipWs();
    if (this.pos < this.text.length) throw new FormulaError('#VALUE');
    return value;
  }

  private peek(): string {
    return this.text[this.pos] ?? '';
  }

  private skipWs(): void {
    while (/\s/.test(this.peek())) this.pos += 1;
  }

  private eat(ch: string): boolean {
    this.skipWs();
    if (this.text.startsWith(ch, this.pos)) {
      this.pos += ch.length;
      return true;
    }
    return false;
  }

  private parseComparison(): Value {
    let left = this.parseAdd();
    this.skipWs();
    const op = ['<=', '>=', '<>', '=', '<', '>'].find((o) =>
      this.text.startsWith(o, this.pos),
    );
    if (op) {
      this.pos += op.length;
      const right = this.parseAdd();
      return compare(left, right, op);
    }
    return left;
  }

  private parseAdd(): Value {
    let left = this.parseMul();
    for (;;) {
      this.skipWs();
      if (this.eat('+')) left = toNumber(left) + toNumber(this.parseMul());
      else if (this.eat('-')) left = toNumber(left) - toNumber(this.parseMul());
      else return left;
    }
  }

  private parseMul(): Value {
    let left = this.parseUnary();
    for (;;) {
      this.skipWs();
      if (this.eat('*')) left = toNumber(left) * toNumber(this.parseUnary());
      else if (this.eat('/')) {
        const divisor = toNumber(this.parseUnary());
        if (divisor === 0) throw new FormulaError('#DIV/0');
        left = toNumber(left) / divisor;
      } else if (this.eat('^')) {
        left = toNumber(left) ** toNumber(this.parseUnary());
      } else return left;
    }
  }

  private parseUnary(): Value {
    this.skipWs();
    if (this.eat('-')) return -toNumber(this.parseUnary());
    if (this.eat('+')) return this.parseUnary();
    return this.parsePrimary();
  }

  private parsePrimary(): Value {
    this.skipWs();
    if (this.eat('(')) {
      const value = this.parseComparison();
      if (!this.eat(')')) throw new FormulaError('#VALUE');
      return value;
    }
    const ch = this.peek();
    if (ch === '"' || ch === "'") {
      const quote = ch;
      this.pos += 1;
      let out = '';
      while (this.pos < this.text.length && this.text[this.pos] !== quote) {
        out += this.text[this.pos++];
      }
      this.pos += 1;
      return out;
    }
    const num = /^\d+(\.\d+)?/.exec(this.text.slice(this.pos));
    if (num) {
      this.pos += num[0].length;
      return Number(num[0]);
    }
    const ident = /^[A-Za-z][A-Za-z0-9.]*/.exec(this.text.slice(this.pos));
    if (!ident) throw new FormulaError('#VALUE');
    this.pos += ident[0].length;
    const name = ident[0];
    this.skipWs();
    if (this.peek() === '(') {
      this.pos += 1;
      return this.callFunction(name);
    }
    const ref = parseRef(name);
    if (!ref) throw new FormulaError('#REF');
    this.skipWs();
    if (this.eat(':')) {
      this.skipWs();
      const second = /^[A-Za-z]+\d+/.exec(this.text.slice(this.pos));
      if (!second) throw new FormulaError('#REF');
      this.pos += second[0].length;
      const end = parseRef(second[0]);
      if (!end) throw new FormulaError('#REF');
      return this.ev.range(ref, end);
    }
    return this.ev.valueAt(ref.row, ref.col);
  }

  private args(): Value[] {
    const out: Value[] = [];
    this.skipWs();
    if (this.eat(')')) return out;
    for (;;) {
      out.push(this.parseComparison());
      this.skipWs();
      if (this.eat(',')) continue;
      if (this.eat(')')) return out;
      throw new FormulaError('#VALUE');
    }
  }

  private callFunction(rawName: string): Value {
    const name = rawName.toUpperCase();
    if (name === 'IF') {
      const a: Value[] = [];
      a.push(this.parseComparison());
      if (!this.eat(',')) throw new FormulaError('#VALUE');
      a.push(this.parseComparison());
      if (this.eat(',')) a.push(this.parseComparison());
      if (!this.eat(')')) throw new FormulaError('#VALUE');
      return truthy(a[0]) ? (a[1] ?? '') : (a[2] ?? '');
    }
    const argv = this.args();
    switch (name) {
      case 'SUM':
        return this.ev.numericArgs(argv).reduce((a, b) => a + b, 0);
      case 'AVERAGE': {
        const nums = this.ev.numericArgs(argv);
        return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
      }
      case 'MIN': {
        const nums = this.ev.numericArgs(argv);
        return nums.length ? Math.min(...nums) : 0;
      }
      case 'MAX': {
        const nums = this.ev.numericArgs(argv);
        return nums.length ? Math.max(...nums) : 0;
      }
      case 'COUNT':
        return this.ev.numericArgs(argv).length;
      case 'VLOOKUP': {
        const lookup = scalar(argv[0]);
        const table = argv[1];
        const colIndex = Math.round(toNumber(argv[2]));
        if (!table || typeof table !== 'object' || table.kind !== 'range') {
          throw new FormulaError('#VALUE');
        }
        if (colIndex < 1) throw new FormulaError('#REF');
        for (const row of table.rows) {
          const key = scalar(row[0]);
          if (String(key) === String(lookup)) {
            const cell = row[colIndex - 1];
            return cell === undefined ? '#REF' : cell;
          }
        }
        return '#N/A';
      }
      default:
        throw new FormulaError('#ERR');
    }
  }
}

/** Evaluate every cell (formulas included). Raw values are preserved. */
export function evaluateSheet(raw: string[][]): SheetEval {
  const ev = new Evaluator(raw);
  const values = raw.map((row, r) =>
    row.map((_, c) => ev.valueAt(r, c)),
  );
  return { values };
}

const formatNumber = (n: number): string => {
  if (!Number.isFinite(n)) return '#ERR';
  const rounded = Math.round(n * 1e10) / 1e10;
  return String(rounded);
};

/** Display text for a computed value. */
export const displayValue = (v: CellValue | CellError | undefined): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return formatNumber(v);
  return v;
};
