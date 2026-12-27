import { lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import ModuleLoadingFallback from '../modules/_shared/ModuleLoadingFallback';

// src/registry/lazy.tsx
// Helper that turns a dynamic `import('./SomePage')` into a render function
// compatible with `ConverterModule.render`. Each module's page component is
// code-split into its own chunk — only loaded when the user opens the module
// — while the entry.tsx metadata (id/title/icon/...) stays eagerly available
// for the Sidebar and CommandPalette.
//
// Usage in entry.tsx:
//   render: lazyModule(() => import('./ImageConverterPage')),
//
// For named exports:
//   render: lazyModule(() => import('./GifStudioPage').then(m => ({ default: m.GifStudioPage }))),
//
// The returned function is stable across renders (the lazy component is
// created once at module init), so React won't remount the page on navigation.

type LazyImporter = () => Promise<{ default: ComponentType } | { [key: string]: ComponentType }>;

export function lazyModule(importer: LazyImporter): () => ReactElement {
  // Wrap the importer so both default-export and named-export patterns work.
  // The lazy() call must run once at module init (not per-render) — we
  // compute it eagerly here, then return a stable render closure.
  const LazyComponent = lazy(async () => {
    const mod = await importer();
    if ('default' in mod && mod.default) {
      return { default: mod.default };
    }
    // Fall back to the first named export if no default.
    const firstNamed = Object.values(mod).find(Boolean);
    if (firstNamed) {
      return { default: firstNamed };
    }
    throw new Error('[lazyModule] importer returned no usable component');
  });

  return () => (
    <Suspense fallback={<ModuleLoadingFallback />}>
      <LazyComponent />
    </Suspense>
  );
}
