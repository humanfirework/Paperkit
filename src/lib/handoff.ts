// src/lib/handoff.ts
// Cross-module handoff channel. A module can hand content to another module
// right before navigating to it — e.g. the AI assistant sends a generated
// reply to Docs, or a Markdown table to Sheets. The payload is consumed once
// by the receiving module on mount.

export type Handoff =
  | { kind: 'docs'; title?: string; html: string }
  | { kind: 'sheets'; title?: string; rows: string[][] };

const KEY = 'paperkit:handoff';

/** Queue a payload for the next module mount. Returns false if storage fails. */
export function sendHandoff(payload: Handoff): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** Read (and clear) a pending payload, but only for the expected module. */
export function takeHandoff<K extends Handoff['kind']>(
  kind: K,
): Extract<Handoff, { kind: K }> | null {
  try {
    const stored = sessionStorage.getItem(KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as Handoff;
    if (!parsed || parsed.kind !== kind) return null;
    sessionStorage.removeItem(KEY);
    return parsed as Extract<Handoff, { kind: K }>;
  } catch {
    return null;
  }
}
