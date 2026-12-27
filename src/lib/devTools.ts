// src/lib/devTools.ts
// Pure logic behind the developer / calculator modules. No DOM / Tauri
// imports so every function can be unit-tested under jsdom.

// ---------------------------------------------------------------------------
// MD5 (RFC 1321) — WebCrypto intentionally omits MD5, yet checksums and legacy
// upload forms still ask for it, so we ship a small, tested implementation.
// ---------------------------------------------------------------------------

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) | 0,
);

export const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

export function md5Bytes(input: Uint8Array): string {
  const len = input.length;
  const paddedLen = ((((len + 8) >> 6) + 1) << 6);
  const padded = new Uint8Array(paddedLen);
  padded.set(input);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLow = (len * 8) >>> 0;
  const bitHigh = Math.floor((len * 8) / 0x100000000) >>> 0;
  view.setUint32(paddedLen - 8, bitLow, true);
  view.setUint32(paddedLen - 4, bitHigh, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      M[i] = view.getUint32(offset + i * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i += 1) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = D;
      D = C;
      C = B;
      const x = (A + F + MD5_K[i] + M[g]) | 0;
      const s = MD5_S[i];
      const rot = (x << s) | (x >>> (32 - s));
      B = (B + rot) | 0;
      A = tmp;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }

  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, a0, true);
  ov.setUint32(4, b0, true);
  ov.setUint32(8, c0, true);
  ov.setUint32(12, d0, true);
  return toHex(out);
}

export function md5Text(text: string): string {
  return md5Bytes(new TextEncoder().encode(text));
}

/** Compute SHA-1 / SHA-256 / SHA-384 / SHA-512 with WebCrypto. */
export async function shaDigest(
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512',
  data: Uint8Array,
): Promise<string> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest(algorithm, copy.buffer);
  return toHex(new Uint8Array(digest));
}

// ---------------------------------------------------------------------------
// Base conversion (BigInt, base 2–36)
// ---------------------------------------------------------------------------

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

export function parseInBase(raw: string, base: number): bigint | null {
  if (!Number.isInteger(base) || base < 2 || base > 36) return null;
  const s = raw.trim().replace(/[\s_]/g, '').toLowerCase();
  if (!s) return null;
  let sign = 1n;
  let body = s;
  if (body.startsWith('-')) {
    sign = -1n;
    body = body.slice(1);
  } else if (body.startsWith('+')) {
    body = body.slice(1);
  }
  if (!body) return null;
  let value = 0n;
  const b = BigInt(base);
  for (const ch of body) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) return null;
    value = value * b + BigInt(d);
  }
  return value * sign;
}

export function formatInBase(value: bigint, base: number): string {
  if (!Number.isInteger(base) || base < 2 || base > 36) return '';
  if (value === 0n) return '0';
  const negative = value < 0n;
  let v = negative ? -value : value;
  const b = BigInt(base);
  let out = '';
  while (v > 0n) {
    out = DIGITS[Number(v % b)] + out;
    v /= b;
  }
  return negative ? `-${out}` : out;
}

// ---------------------------------------------------------------------------
// Unit conversion
// ---------------------------------------------------------------------------

export type UnitCategory =
  | 'length'
  | 'mass'
  | 'temperature'
  | 'area'
  | 'volume'
  | 'data'
  | 'time';

export interface UnitDef {
  id: string;
  zh: string;
  en: string;
  /** Multiplier to the category's base unit. */
  factor: number;
}

export const UNIT_TABLE: Record<Exclude<UnitCategory, 'temperature'>, UnitDef[]> = {
  length: [
    { id: 'mm', zh: '毫米 mm', en: 'Millimeter (mm)', factor: 0.001 },
    { id: 'cm', zh: '厘米 cm', en: 'Centimeter (cm)', factor: 0.01 },
    { id: 'm', zh: '米 m', en: 'Meter (m)', factor: 1 },
    { id: 'km', zh: '千米 km', en: 'Kilometer (km)', factor: 1000 },
    { id: 'in', zh: '英寸 in', en: 'Inch (in)', factor: 0.0254 },
    { id: 'ft', zh: '英尺 ft', en: 'Foot (ft)', factor: 0.3048 },
    { id: 'yd', zh: '码 yd', en: 'Yard (yd)', factor: 0.9144 },
    { id: 'mile', zh: '英里 mi', en: 'Mile (mi)', factor: 1609.344 },
    { id: 'nmi', zh: '海里 nmi', en: 'Nautical mile (nmi)', factor: 1852 },
    { id: 'li', zh: '里', en: 'Li (Chinese mile)', factor: 500 },
  ],
  mass: [
    { id: 'mg', zh: '毫克 mg', en: 'Milligram (mg)', factor: 0.000001 },
    { id: 'g', zh: '克 g', en: 'Gram (g)', factor: 0.001 },
    { id: 'kg', zh: '千克 kg', en: 'Kilogram (kg)', factor: 1 },
    { id: 't', zh: '吨 t', en: 'Metric ton (t)', factor: 1000 },
    { id: 'jin', zh: '斤', en: 'Jin (500 g)', factor: 0.5 },
    { id: 'lb', zh: '磅 lb', en: 'Pound (lb)', factor: 0.45359237 },
    { id: 'oz', zh: '盎司 oz', en: 'Ounce (oz)', factor: 0.028349523125 },
  ],
  area: [
    { id: 'cm2', zh: '平方厘米 cm²', en: 'Square centimeter', factor: 0.0001 },
    { id: 'm2', zh: '平方米 m²', en: 'Square meter', factor: 1 },
    { id: 'ha', zh: '公顷 ha', en: 'Hectare (ha)', factor: 10000 },
    { id: 'mu', zh: '亩', en: 'Mu (Chinese acre)', factor: 2000 / 3 },
    { id: 'km2', zh: '平方千米 km²', en: 'Square kilometer', factor: 1000000 },
    { id: 'ft2', zh: '平方英尺 ft²', en: 'Square foot', factor: 0.09290304 },
    { id: 'acre', zh: '英亩 acre', en: 'Acre', factor: 4046.8564224 },
  ],
  volume: [
    { id: 'ml', zh: '毫升 mL', en: 'Milliliter (mL)', factor: 0.001 },
    { id: 'l', zh: '升 L', en: 'Liter (L)', factor: 1 },
    { id: 'm3', zh: '立方米 m³', en: 'Cubic meter', factor: 1000 },
    { id: 'gal', zh: '美制加仑 gal', en: 'US gallon', factor: 3.785411784 },
    { id: 'ft3', zh: '立方英尺 ft³', en: 'Cubic foot', factor: 28.316846592 },
  ],
  data: [
    { id: 'bit', zh: '比特 bit', en: 'Bit (b)', factor: 0.125 },
    { id: 'b', zh: '字节 B', en: 'Byte (B)', factor: 1 },
    { id: 'kb', zh: '千字节 KB', en: 'Kilobyte (KB)', factor: 1024 },
    { id: 'mb', zh: '兆字节 MB', en: 'Megabyte (MB)', factor: 1024 ** 2 },
    { id: 'gb', zh: '吉字节 GB', en: 'Gigabyte (GB)', factor: 1024 ** 3 },
    { id: 'tb', zh: '太字节 TB', en: 'Terabyte (TB)', factor: 1024 ** 4 },
  ],
  time: [
    { id: 'ms', zh: '毫秒 ms', en: 'Millisecond (ms)', factor: 0.001 },
    { id: 's', zh: '秒 s', en: 'Second (s)', factor: 1 },
    { id: 'min', zh: '分钟 min', en: 'Minute (min)', factor: 60 },
    { id: 'h', zh: '小时 h', en: 'Hour (h)', factor: 3600 },
    { id: 'd', zh: '天 d', en: 'Day (d)', factor: 86400 },
    { id: 'wk', zh: '周 wk', en: 'Week (wk)', factor: 604800 },
  ],
};

export const TEMP_UNITS: { id: 'c' | 'f' | 'k'; zh: string; en: string }[] = [
  { id: 'c', zh: '摄氏度 °C', en: 'Celsius (°C)' },
  { id: 'f', zh: '华氏度 °F', en: 'Fahrenheit (°F)' },
  { id: 'k', zh: '开尔文 K', en: 'Kelvin (K)' },
];

export function convertUnit(
  category: UnitCategory,
  value: number,
  from: string,
  to: string,
): number {
  if (!Number.isFinite(value)) return NaN;
  if (category === 'temperature') {
    const toC =
      from === 'f' ? ((value - 32) * 5) / 9 : from === 'k' ? value - 273.15 : value;
    if (to === 'f') return (toC * 9) / 5 + 32;
    if (to === 'k') return toC + 273.15;
    return toC;
  }
  const units = UNIT_TABLE[category];
  const fromUnit = units.find((u) => u.id === from);
  const toUnit = units.find((u) => u.id === to);
  if (!fromUnit || !toUnit) return NaN;
  return (value * fromUnit.factor) / toUnit.factor;
}

// ---------------------------------------------------------------------------
// Random password generator (crypto-backed, unbiased sampling)
// ---------------------------------------------------------------------------

export interface PasswordOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
}

const CHARSETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?~',
};

function randomInt(max: number): number {
  if (max <= 0) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : undefined;
  if (!cryptoObj?.getRandomValues) return Math.floor(Math.random() * max);
  let v = 0;
  do {
    cryptoObj.getRandomValues(buf);
    v = buf[0];
  } while (v >= limit);
  return v % max;
}

export function generatePassword(opts: PasswordOptions): string {
  const groups: string[] = [];
  if (opts.lower) groups.push(CHARSETS.lower);
  if (opts.upper) groups.push(CHARSETS.upper);
  if (opts.digits) groups.push(CHARSETS.digits);
  if (opts.symbols) groups.push(CHARSETS.symbols);
  if (groups.length === 0) return '';
  const pool = groups.join('');
  const len = Math.max(groups.length, Math.min(256, Math.floor(opts.length)));
  const chars: string[] = [];
  for (const g of groups) chars.push(g[randomInt(g.length)]);
  while (chars.length < len) chars.push(pool[randomInt(pool.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function passwordStrength(pwd: string): 0 | 1 | 2 | 3 | 4 {
  if (!pwd) return 0;
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (pwd.length >= 18) score += 1;
  const kinds =
    Number(/[a-z]/.test(pwd)) +
    Number(/[A-Z]/.test(pwd)) +
    Number(/\d/.test(pwd)) +
    Number(/[^a-zA-Z0-9]/.test(pwd));
  if (kinds >= 3) score += 1;
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
}

// ---------------------------------------------------------------------------
// Line diff (LCS)
// ---------------------------------------------------------------------------

export interface DiffRow {
  type: 'same' | 'add' | 'del';
  text: string;
}

export function diffLines(
  left: string,
  right: string,
): { rows: DiffRow[]; added: number; removed: number } {
  const a = left.split(/\r?\n/);
  const b = right.split(/\r?\n/);
  const n = a.length;
  const m = b.length;
  // Guard against pathological inputs (≈ 4M cells cap).
  if (n * m > 4_000_000) {
    const rows: DiffRow[] = [
      ...a.map((text): DiffRow => ({ type: 'del', text })),
      ...b.map((text): DiffRow => ({ type: 'add', text })),
    ];
    return { rows, added: m, removed: n };
  }
  const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: 'del', text: a[i] });
      removed += 1;
      i += 1;
    } else {
      rows.push({ type: 'add', text: b[j] });
      added += 1;
      j += 1;
    }
  }
  while (i < n) {
    rows.push({ type: 'del', text: a[i] });
    removed += 1;
    i += 1;
  }
  while (j < m) {
    rows.push({ type: 'add', text: b[j] });
    added += 1;
    j += 1;
  }
  return { rows, added, removed };
}

// ---------------------------------------------------------------------------
// JWT decode
// ---------------------------------------------------------------------------

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
}

function base64UrlToBytes(part: string): Uint8Array {
  const pad = part.length % 4 === 0 ? '' : '='.repeat(4 - (part.length % 4));
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function decodeJwt(token: string): DecodedJwt {
  const parts = token.trim().split('.');
  if (parts.length < 2) throw new Error('JWT 格式无效：需要至少 2 段用 "." 分隔的字符串');
  const decodePart = (part: string): Record<string, unknown> => {
    const text = new TextDecoder().decode(base64UrlToBytes(part));
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JWT 段不是 JSON 对象');
    }
    return parsed as Record<string, unknown>;
  };
  return {
    header: decodePart(parts[0]),
    payload: decodePart(parts[1]),
    signature: parts[2] ?? '',
  };
}