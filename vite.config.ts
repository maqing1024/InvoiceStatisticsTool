import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  optimizeDeps: {
    include: ["xlsx-js-style"],
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
