// src/command-palette/fuzzyMatch.ts
// Lightweight subsequence fuzzy matcher. Case-insensitive, supports
// out-of-order character matches (e.g. "mp3" matches "MP3 转码") and
// rewards consecutive matches with a higher score.
//
// `matchCommand` extends this with pinyin matching so that "tp" matches
// "图片转换" (pinyin first letters) — essential for the Chinese UI.

import { pinyin } from 'pinyin-pro';

export interface FuzzyResult {
  matched: boolean;
  score: number;
}

/**
 * Subsequence fuzzy match. Returns { matched, score } where a higher score
 * means a better match. Scoring rules:
 *   - Each matched char contributes +1 base.
 *   - Consecutive matches add a +3 bonus per char (rewards substrings).
 *   - A match at the start of a word boundary adds +5.
 *   - Penalty proportional to the gap between matched chars.
 * Empty query matches everything with score 0.
 */
export const fuzzyMatch = (query: string, target: string): FuzzyResult => {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return { matched: true, score: 0 };

  const t = target.toLowerCase();
  if (t.length === 0) return { matched: false, score: 0 };

  // Fast path: exact substring → strong match.
  const substringIdx = t.indexOf(q);
  if (substringIdx >= 0) {
    // Prefix substring gets a bigger bonus.
    const boundaryBonus =
      substringIdx === 0 ||
      /[\s\-_/.]/.test(t[substringIdx - 1] ?? '')
        ? 30
        : 15;
    return {
      matched: true,
      score: 60 + boundaryBonus + q.length * 2,
    };
  }

  // Subsequence walk.
  let qi = 0;
  let score = 0;
  let lastIdx = -1;
  let consecutive = 0;
  let firstMatch = true;

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      // Boundary bonus on the first matched char of a word.
      const isBoundary =
        ti === 0 || /[\s\-_/.]/.test(t[ti - 1] ?? '');
      if (firstMatch || isBoundary) {
        score += 5;
      }
      // Consecutive bonus.
      if (!firstMatch && lastIdx === ti - 1) {
        consecutive += 1;
        score += 3 * consecutive;
      } else {
        consecutive = 0;
        score += 1;
      }
      // Gap penalty: chars skipped between matches reduce the score.
      if (!firstMatch) {
        const gap = ti - lastIdx - 1;
        score -= Math.min(gap, 10);
      }
      lastIdx = ti;
      qi += 1;
      firstMatch = false;
    }
  }

  return qi === q.length
    ? { matched: true, score: Math.max(score, 1) }
    : { matched: false, score: 0 };
};

/**
 * Pinyin first-letter signature. CJK chars map to their first pinyin letter;
 * ASCII passes through. e.g. "图片转换" → "tpzh", "MP3 转码" → "MP3 zm".
 */
const pinyinFirstLetters = (s: string): string => {
  return pinyin(s, { pattern: 'first', toneType: 'none', type: 'array' })
    .map((py) => py.toLowerCase())
    .join('');
};

/**
 * Full pinyin signature (no tones). e.g. "图片转换" → "tupianzhuanhuan".
 */
const pinyinFull = (s: string): string => {
  return pinyin(s, { pattern: 'pinyin', toneType: 'none', type: 'array' })
    .map((py) => py.toLowerCase())
    .join('');
};

/**
 * Multi-target match for command palette entries. Tries, in order:
 *   1. Direct fuzzy on the label (highest weight)
 *   2. Direct fuzzy on the hint (0.7× weight)
 *   3. Direct fuzzy on optional keywords (0.55× weight) — module tags / file
 *      formats, e.g. "zip" → 归档压缩, "ncm" → NCM 解密
 *   4. Pinyin first-letter fuzzy on the label (0.85× — strong for "tp" → "图片")
 *   5. Full pinyin fuzzy on the label (0.6× — for "tupian" → "图片")
 *
 * Returns the best score across all targets, or `{ matched: false }` if none
 * matched.
 */
export const matchCommand = (
  query: string,
  label: string,
  hint?: string,
  keywords?: string[],
): FuzzyResult => {
  const labelResult = fuzzyMatch(query, label);
  const hintResult = hint ? fuzzyMatch(query, hint) : { matched: false, score: 0 };

  // Keyword targets (module tags / formats) are plain ASCII-ish strings, so a
  // direct fuzzy pass is enough — no pinyin expansion needed.
  let keywordResult: FuzzyResult = { matched: false, score: 0 };
  if (keywords && keywords.length > 0) {
    for (const kw of keywords) {
      if (!kw) continue;
      const r = fuzzyMatch(query, kw);
      if (r.matched && r.score > keywordResult.score) keywordResult = r;
    }
  }

  // Pinyin signatures are computed lazily — only if direct match failed and
  // the query is short enough that pinyin typing is plausible.
  let py1Result: FuzzyResult = { matched: false, score: 0 };
  let pyFullResult: FuzzyResult = { matched: false, score: 0 };
  const q = query.trim();
  if (q.length > 0 && q.length <= 12 && !labelResult.matched) {
    const py1 = pinyinFirstLetters(label);
    py1Result = fuzzyMatch(query, py1);
    if (!py1Result.matched) {
      const pyF = pinyinFull(label);
      pyFullResult = fuzzyMatch(query, pyF);
    }
  }

  const matched =
    labelResult.matched ||
    hintResult.matched ||
    keywordResult.matched ||
    py1Result.matched ||
    pyFullResult.matched;
  const score = Math.max(
    labelResult.score,
    hintResult.score * 0.7,
    keywordResult.score * 0.55,
    py1Result.score * 0.85,
    pyFullResult.score * 0.6,
  );
  return { matched, score };
};
