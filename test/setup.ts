// test/setup.ts
// Global test setup for vitest. Runs once before each test file. Mocks the
// Tauri runtime APIs so registry/command-palette stores can be imported in
// jsdom without the real Tauri shell — every invoke returns a deterministic
// stub, listen() returns a no-op unlisten, and the plugin-store / plugin-dialog
// / plugin-fs shims keep module-graph side effects quiet.

import { vi, afterEach, beforeEach } from 'vitest';

// --- @tauri-apps/api/core (invoke, convertFileSrc) -----------------------
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (_cmd: string, _args?: unknown) => {
    // Default stub — individual tests can override with mockReturnValue.
    return { ok: true };
  }),
  convertFileSrc: vi.fn((path: string) => `mock-asset://${path}`),
  isTauri: vi.fn(() => false),
}));

// --- @tauri-apps/api/event (listen) --------------------------------------
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => vi.fn(() => undefined) as unknown as () => void),
  emit: vi.fn(async () => undefined),
  once: vi.fn(async () => vi.fn(() => undefined) as unknown as () => void),
}));

// --- @tauri-apps/api/window (getCurrentWindow) ---------------------------
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    minimize: vi.fn(async () => undefined),
    maximize: vi.fn(async () => undefined),
    toggleMaximize: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    onResized: vi.fn(async () => vi.fn(() => undefined)),
    onThemeChanged: vi.fn(async () => vi.fn(() => undefined)),
  }),
}));

// --- @tauri-apps/plugin-store --------------------------------------------
const _storeCache = new Map<string, unknown>();
vi.mock('@tauri-apps/plugin-store', () => ({
  load: vi.fn(async () => ({
    get: vi.fn(async (key: string) => _storeCache.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      _storeCache.set(key, value);
    }),
    save: vi.fn(async () => undefined),
    delete: vi.fn(async (key: string) => {
      _storeCache.delete(key);
    }),
    clear: vi.fn(async () => {
      _storeCache.clear();
    }),
  })),
}));

// --- @tauri-apps/plugin-dialog -------------------------------------------
vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(async () => null),
  save: vi.fn(async () => null),
  ask: vi.fn(async () => true),
  confirm: vi.fn(async () => true),
  message: vi.fn(async () => undefined),
}));

// --- @tauri-apps/plugin-fs -----------------------------------------------
vi.mock('@tauri-apps/plugin-fs', () => ({
  readFile: vi.fn(async () => new Uint8Array()),
  writeFile: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
  exists: vi.fn(async () => false),
  readDir: vi.fn(async () => []),
  mkdir: vi.fn(async () => undefined),
}));

// --- jsdom polyfills -----------------------------------------------------
// jsdom provides localStorage, but stub `matchMedia` + `requestAnimationFrame`
// since stores / framer-motion touch them on import.
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }),
  });
}

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 0)) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) =>
    clearTimeout(id)) as typeof cancelAnimationFrame;
}

// Reset zustand persist + stores between tests so suites start clean.
beforeEach(() => {
  _storeCache.clear();
  localStorage.clear();
});

afterEach(() => {
  vi.clearAllMocks();
});
