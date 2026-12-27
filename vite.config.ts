import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "/src"),
    },
  },
  // Tauri expects a fixed port; if not available it will fail.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: {
      // Tell vite to ignore watching src-tauri (Rust/Python sources)
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: "es2022",
    minify: "esbuild",
    sourcemap: false,
    rollupOptions: {
      output: {
        // Vendor splits: keep heavy deps in stable chunks so app code
        // changes don't invalidate the cache. Order matters only for
        // preloading hints, not for correctness.
        manualChunks: {
          // React core + scheduler: hot path, almost never changes.
          "react-vendor": ["react", "react-dom"],
          // Framer Motion: ~80KB, used app-wide but isolated from React core.
          motion: ["framer-motion"],
          // i18next + react-i18next + detector: ~60KB, loads once at boot.
          i18n: [
            "i18next",
            "react-i18next",
            "i18next-browser-languagedetector",
          ],
          // mathjs: ~150KB, only used by inline calculator action.
          math: ["mathjs"],
        },
      },
    },
  },
});
