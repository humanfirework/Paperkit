import { describe, expect, it } from 'vitest';
import {
  cellLabel,
  displayValue,
  evaluateSheet,
} from '../../src/modules/sheets/sheetEngine';

// src/test — spreadsheet engine. Pin the formula subset the Sheets module
// advertises: arithmetic, ranges, IF, VLOOKUP, cycles and errors.

const at = (raw: string[][], r: number, c: number): string =>
  displayValue(evaluateSheet(raw).values[r]?.[c]);

describe('sheetEngine', () => {
  it('evaluates arithmetic and cell references', () => {
    const raw = [['1'], ['2'], ['=A1+A2*3']];
    expect(at(raw, 2, 0)).toBe('7');
  });

  it('aggregates ranges', () => {
    const raw = [['1'], ['2'], ['3'], ['=SUM(A1:A3)'], ['=AVERAGE(A1:A3)'], ['=MIN(A1:A3)'], ['=MAX(A1:A3)'], ['=COUNT(A1:A3)']];
    expect(at(raw, 3, 0)).toBe('6');
    expect(at(raw, 4, 0)).toBe('2');
    expect(at(raw, 5, 0)).toBe('1');
    expect(at(raw, 6, 0)).toBe('3');
    expect(at(raw, 7, 0)).toBe('3');
  });

  it('supports IF with comparisons', () => {
    const raw = [['5'], ['=IF(A1>3,"big","small")']];
    expect(at(raw, 1, 0)).toBe('big');
    const raw2 = [['2'], ['=IF(A1>3,"big","small")']];
    expect(at(raw2, 1, 0)).toBe('small');
  });

  it('supports VLOOKUP over a range', () => {
    const raw = [
      ['a', '10'],
      ['b', '20'],
      ['=VLOOKUP("b",A1:B2,2)'],
    ];
    expect(at(raw, 2, 0)).toBe('20');
  });

  it('detects circular references', () => {
    const raw = [['=B1', '=A1']];
    expect(at(raw, 0, 0)).toBe('#CYCLE');
    expect(at(raw, 0, 1)).toBe('#CYCLE');
  });

  it('reports division by zero and unknown functions', () => {
    const raw = [['=1/0', '=NOPE(1)']];
    expect(at(raw, 0, 0)).toBe('#DIV/0');
    expect(at(raw, 0, 1)).toBe('#ERR');
  });

  it('formats cell labels', () => {
    expect(cellLabel(0, 0)).toBe('A1');
    expect(cellLabel(9, 27)).toBe('AB10');
  });
});
