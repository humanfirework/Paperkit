import { describe, expect, it } from 'vitest';
import {
  convertUnit,
  decodeJwt,
  diffLines,
  formatInBase,
  generatePassword,
  md5Bytes,
  md5Text,
  parseInBase,
  passwordStrength,
  toHex,
} from '../../src/lib/devTools';

describe('MD5 (RFC 1321 vectors)', () => {
  it('matches the standard test vectors', () => {
    expect(md5Text('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Text('a')).toBe('0cc175b9c0f1b6a831c399e269772661');
    expect(md5Text('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Text('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');
    expect(md5Text('abcdefghijklmnopqrstuvwxyz')).toBe('c3fcd3d76192e4007dfb496cca67e13b');
    expect(md5Text('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789')).toBe(
      'd174ab98d277d9f5a5611c2c9f419d9f',
    );
  });

  it('handles multi-block input and UTF-8 bytes', () => {
    // 56 bytes is the classic pad-to-next-block boundary.
    const boundary = '12345678901234567890123456789012345678901234567890123456';
    expect(md5Text(boundary)).toBe('49f193adce178490e34d1b3a4ec0064c');
    expect(md5Text('中文')).toBe('a7bac2239fcdcb3a067903d8077c4a07');
    expect(md5Text('中文')).toBe(md5Bytes(new TextEncoder().encode('中文')));
    expect(toHex(new Uint8Array([0, 15, 255]))).toBe('000fff');
  });
});

describe('base conversion', () => {
  it('parses and formats bases 2–36', () => {
    expect(parseInBase('ff', 16)).toBe(255n);
    expect(parseInBase('11111111', 2)).toBe(255n);
    expect(parseInBase('0x1A', 16)).toBe(null);
    expect(parseInBase('  -1 010 ', 2)).toBe(-10n);
    expect(formatInBase(255n, 16)).toBe('ff');
    expect(formatInBase(255n, 2)).toBe('11111111');
    expect(formatInBase(35n, 36)).toBe('z');
    expect(formatInBase(0n, 10)).toBe('0');
    expect(formatInBase(-255n, 16)).toBe('-ff');
  });

  it('supports huge BigInt values beyond Number.MAX_SAFE_INTEGER', () => {
    const big = '123456789012345678901234567890';
    expect(formatInBase(parseInBase(big, 10)!, 10)).toBe(big);
    expect(parseInBase(formatInBase(parseInBase(big, 10)!, 16), 16)).toBe(parseInBase(big, 10));
  });

  it('rejects invalid bases and digits', () => {
    expect(parseInBase('10', 1)).toBe(null);
    expect(parseInBase('10', 37)).toBe(null);
    expect(parseInBase('2', 2)).toBe(null);
    expect(parseInBase('', 10)).toBe(null);
    expect(formatInBase(10n, 1)).toBe('');
  });
});

describe('unit conversion', () => {
  it('converts length, mass, data and time', () => {
    expect(convertUnit('length', 1, 'm', 'cm')).toBeCloseTo(100);
    expect(convertUnit('length', 1, 'mile', 'km')).toBeCloseTo(1.609344);
    expect(convertUnit('mass', 1, 'jin', 'g')).toBeCloseTo(500);
    expect(convertUnit('mass', 1, 'lb', 'g')).toBeCloseTo(453.59237);
    expect(convertUnit('data', 1, 'mb', 'kb')).toBe(1024);
    expect(convertUnit('time', 1, 'h', 'min')).toBe(60);
    expect(convertUnit('area', 1, 'mu', 'm2')).toBeCloseTo(666.6667, 3);

    expect(convertUnit('length', 1, 'm', 'm')).toBeCloseTo(1);
    expect(convertUnit('length', 1, 'm', 'nope')).toBeNaN();
    expect(convertUnit('length', NaN, 'm', 'cm')).toBeNaN();
  });

  it('converts temperatures', () => {
    expect(convertUnit('temperature', 0, 'c', 'f')).toBeCloseTo(32);
    expect(convertUnit('temperature', 100, 'c', 'k')).toBeCloseTo(373.15);
    expect(convertUnit('temperature', 32, 'f', 'c')).toBeCloseTo(0);
    expect(convertUnit('temperature', 212, 'f', 'k')).toBeCloseTo(373.15);
    expect(convertUnit('temperature', 0, 'k', 'c')).toBeCloseTo(-273.15);
    expect(convertUnit('temperature', 0, 'c', 'c')).toBeCloseTo(0);
  });
});

describe('password generator', () => {
  it('respects length and character sets', () => {
    const pwd = generatePassword({ length: 24, lower: true, upper: true, digits: true, symbols: true });
    expect(pwd).toHaveLength(24);
    expect(/[a-z]/.test(pwd)).toBe(true);
    expect(/[A-Z]/.test(pwd)).toBe(true);
    expect(/\d/.test(pwd)).toBe(true);
    expect(/[^a-zA-Z0-9]/.test(pwd)).toBe(true);

    const digitsOnly = generatePassword({ length: 10, lower: false, upper: false, digits: true, symbols: false });
    expect(digitsOnly).toMatch(/^\d{10}$/);
    expect(generatePassword({ length: 10, lower: false, upper: false, digits: false, symbols: false })).toBe('');
  });

  it('never returns fewer characters than selected groups', () => {
    const pwd = generatePassword({ length: 1, lower: true, upper: true, digits: true, symbols: true });
    expect(pwd).toHaveLength(4);
  });

  it('scores password strength from 0 to 4', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('abc')).toBe(0);
    expect(passwordStrength('abcdefgh')).toBe(1);
    expect(passwordStrength('abcdefgh1234')).toBe(2);
    expect(passwordStrength('Abcdefgh1234')).toBe(3);
    expect(passwordStrength('Abcdefgh1234!@#$%^&')).toBe(4);
  });
});

describe('diffLines', () => {
  it('computes a line-level LCS diff', () => {
    const { rows, added, removed } = diffLines('a\nb\nc\nd', 'a\nb\nx\nc\ny');
    expect(added).toBe(2);
    expect(removed).toBe(1);
    const text = rows.map((r) => `${r.type}:${r.text}`).join('\n');
    expect(text).toBe(['same:a', 'same:b', 'add:x', 'same:c', 'del:d', 'add:y'].join('\n'));
  });

  it('returns nothing added or removed for identical input', () => {
    const { rows, added, removed } = diffLines('same\ntext', 'same\ntext');
    expect(rows.every((r) => r.type === 'same')).toBe(true);
    expect(added).toBe(0);
    expect(removed).toBe(0);
  });

  it('falls back cleanly for huge inputs', () => {
    const left = Array.from({ length: 2100 }, (_, i) => `L${i}`).join('\n');
    const right = Array.from({ length: 2100 }, (_, i) => `R${i}`).join('\n');
    const { added, removed } = diffLines(left, right);
    expect(added).toBe(2100);
    expect(removed).toBe(2100);
  });
});

describe('decodeJwt', () => {
  const token =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
    'eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.' +
    'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

  it('decodes header, payload and signature', () => {
    const out = decodeJwt(token);
    expect(out.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(out.payload).toEqual({ sub: '1234567890', name: 'John Doe', iat: 1516239022 });
    expect(out.signature).toBe('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c');
  });

  it('supports unsigned tokens and Unicode payloads', () => {
    const header = btoa(JSON.stringify({ alg: 'none' })).replace(/=+$/, '');
    const utf8 = new TextEncoder().encode(JSON.stringify({ name: '纸盒' }));
    const payload = btoa(String.fromCharCode(...utf8))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const out = decodeJwt(`${header}.${payload}.`);
    expect(out.header).toEqual({ alg: 'none' });
    expect(out.payload).toEqual({ name: '纸盒' });
    expect(out.signature).toBe('');
  });

  it('throws on malformed tokens', () => {
    expect(() => decodeJwt('not-a-jwt')).toThrow();
    expect(() => decodeJwt('abc.def')).toThrow();
    expect(() => decodeJwt('a.b.c')).toThrow();
  });
});