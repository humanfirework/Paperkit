import { defineConfig } from "vitest/config";
import path from "node:path";

// Vitest 2 bundles its own Vite 5 types, while the app builds with Vite 6 —
// keeping the test config in its own file avoids the type conflict.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    include: ["test/unit/**/*.test.{ts,tsx}"],
  },
});