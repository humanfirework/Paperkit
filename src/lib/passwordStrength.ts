// src/lib/passwordStrength.ts
// Password strength estimator for the Archive module's encrypt flow.
// Combines length scoring, character variety, a small common-password
// denylist, and mild penalties for repeated / sequential patterns. Returns a
// 0-100 score plus a weak/medium/strong level and UI colour token.

// Common weak passwords to reject (subset of rockyou-style list)
const COMMON_PASSWORDS = new Set([
  'password', '123456', '12345678', 'qwerty', 'abc123', 'monkey', 'letmein',
  'dragon', 'master', 'shadow', '123456789', 'password1', 'admin', 'welcome',
  'login', 'passw0rd', 'iloveyou', 'princess', 'sunshine', 'football',
  '111111', '000000', '654321', '123123', '666666', '888888',
]);

export type PasswordStrength = 'weak' | 'medium' | 'strong';

export interface StrengthResult {
  level: PasswordStrength;
  score: number; // 0-100
  label: string;
  color: string;
  suggestions: string[];
}

export function checkPasswordStrength(password: string): StrengthResult {
  if (!password) {
    return { level: 'weak', score: 0, label: '', color: 'var(--color-text-subtle)', suggestions: [] };
  }

  let score = 0;
  const suggestions: string[] = [];

  // Length scoring
  if (password.length >= 8) score += 20;
  else suggestions.push('Use at least 8 characters');
  if (password.length >= 12) score += 15;
  if (password.length >= 16) score += 10;

  // Character variety
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  const varietyCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  score += varietyCount * 15;

  if (!hasUpper) suggestions.push('Add uppercase letters');
  if (!hasSymbol) suggestions.push('Add symbols (!@#$...)');

  // Penalty for common passwords
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    score = Math.min(score, 15);
    suggestions.unshift('This is a commonly used password');
  }

  // Penalty for repeated patterns (aaa, 111, abc)
  if (/(.)\1{2,}/.test(password)) score -= 10;
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|qwer)/i.test(password)) score -= 10;

  score = Math.max(0, Math.min(100, score));

  let level: PasswordStrength;
  let label: string;
  let color: string;

  if (score < 40) {
    level = 'weak';
    label = '弱';
    color = 'var(--color-error)';
  } else if (score < 70) {
    level = 'medium';
    label = '中';
    color = 'var(--color-warning)';
  } else {
    level = 'strong';
    label = '强';
    color = 'var(--color-success)';
  }

  return { level, score, label, color, suggestions };
}
