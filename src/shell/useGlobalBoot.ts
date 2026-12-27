import { useEffect } from 'react';
import { useNavigation } from '../store/useNavigation';

// src/shell/useGlobalBoot.ts
// Front-end-side boot hooks for the Nexus shell.
//
// 1. `useDeepLinkRouting` — parses a `nexus://`-style intent from the URL
//    hash / query string and routes it to the matching module. The Tauri
//    deep-link plugin (not yet wired on the Rust side) will eventually feed
//    `nexus://module/<id>?prompt=...` into the same parse path, so the front
//    end is ready the moment the plugin lands. In a plain browser dev
//    session the same intent works via `#nexus/module/ai-assistant?prompt=hi`.
//
// 2. `useGlassEffectLevel` — probes the platform's ability to render native
//    window vibrancy / backdrop-filter and stamps a `data-glass-level`
//    attribute on `<html>` so CSS can degrade gracefully:
//      • `full`    — backdrop-filter supported (modern Chromium / Safari)
//      • `fallback`— backdrop-filter missing → CSS falls back to solid tints
//      • `reduced` — user prefers reduced transparency → tints stay solid
//
//    Mirrors vibe-editor's `SetWindowEffectsResult { applied }` pattern: the
//    Rust side returns whether the native effect took, and the UI degrades.
//    Here we do the front-end half; the Rust half is a follow-up task once
//    `tauri-plugin-window-state` / `window-vibrancy` land in Cargo.toml.

/**
 * Parse a deep-link intent from the current URL.
 *
 * Supported shapes (case-insensitive scheme; legacy `nexus` is still accepted):
 *   • `#paperkit/module/<id>`                → activate module <id>
 *   • `#paperkit/module/<id>?prompt=<text>`  → activate module + stash a prompt
 *   • `?paperkit=module/<id>`                → same, via query string
 *
 * The prompt is stashed into `sessionStorage` under `paperkit:ai:pending-prompt`
 * (read by AiAssistantPage) so the routing stays storage-agnostic.
 */
const parseIntent = (raw: string): { moduleId: string; prompt?: string } | null => {
  // Accept either `paperkit/module/...` or `module/...` (the leading
  // `paperkit://` is stripped by the time we get here, since the URL fragment
  // / query parser already consumed it).
  const m = raw.match(/^(?:nexus|paperkit):\/\/?|^(?:nexus|paperkit)\/?|^/i);
  const cleaned = raw.replace(m?.[0] ?? '', '');
  const match = cleaned.match(/^module\/([\w-]+)(?:\?(.*))?$/i);
  if (!match) return null;
  const moduleId = match[1];
  let prompt: string | undefined;
  if (match[2]) {
    const params = new URLSearchParams(match[2]);
    prompt = params.get('prompt') ?? undefined;
  }
  return { moduleId, prompt };
};

export const useDeepLinkRouting = (): void => {
  useEffect(() => {
    const apply = (raw: string): void => {
      const intent = parseIntent(raw);
      if (!intent) return;
      if (intent.prompt) {
        try {
          sessionStorage.setItem('paperkit:ai:pending-prompt', intent.prompt);
        } catch {
          // sessionStorage may be unavailable; routing still proceeds.
        }
      }
      useNavigation.getState().setActiveModule(intent.moduleId);
    };

    // Initial parse: hash takes precedence, then `?paperkit=` query.
    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    const searchParams =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : null;
    const query =
      searchParams?.get('paperkit') ?? searchParams?.get('nexus') ?? '';
    if (hash) apply(hash);
    else if (query) apply(query);

    // Live updates (user pastes a deep link into the same tab). The hashchange
    // event covers the common case; popstate covers back/forward navigation.
    const onHash = (): void => apply(window.location.hash.slice(1));
    const onPop = (): void => apply(window.location.hash.slice(1));
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onPop);
    };
  }, []);
};

/**
 * Probe the platform's glass-effect capability and stamp
 * `data-glass-level="full|fallback|reduced"` on `<html>`. CSS variables and
 * the `.glass` / `.glass-strong` classes read this attribute to decide
 * whether to apply `backdrop-filter` or fall back to solid tints.
 */
export const useGlassEffectLevel = (): void => {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    // Reduced transparency preference wins outright — mirrors macOS
    // "Reduce Transparency" setting and Windows high-contrast mode.
    const reduceTransparency =
      typeof matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-transparency: reduce)').matches;

    let level: 'full' | 'fallback' | 'reduced';
    if (reduceTransparency) {
      level = 'reduced';
    } else {
      // backdrop-filter support check — covers `-webkit-backdrop-filter`
      // (Safari) and the unprefixed form (modern Chromium / Firefox 103+).
      // We use getPropertyValue('backdrop-filter') because the standard
      // CSSStyleDeclaration type doesn't expose the `webkitBackdropFilter`
      // alias — getPropertyValue returns the resolved string regardless of
      // which prefix the engine used.
      const probe = document.createElement('div');
      probe.style.cssText =
        'backdrop-filter: blur(1px); -webkit-backdrop-filter: blur(1px);';
      const unprefixed = probe.style.getPropertyValue('backdrop-filter');
      const prefixed = probe.style.getPropertyValue('-webkit-backdrop-filter');
      const supported = unprefixed !== '' || prefixed !== '';
      level = supported ? 'full' : 'fallback';
    }

    root.setAttribute('data-glass-level', level);

    const mq = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const onChange = (): void => {
      root.setAttribute(
        'data-glass-level',
        mq.matches ? 'reduced' : 'full',
      );
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
};
