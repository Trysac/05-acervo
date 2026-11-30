import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    name: "operations",
    environment: "node",
    globals: true,
    include: ["src/**/*.test.ts"],
  },
  // The engine's own modules import each other through "@/" (ADR 0002).
  resolve: {
    alias: { "@": path.resolve(__dirname, "../engine/src") },
  },
});
