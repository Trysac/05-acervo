import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    name: "engine",
    environment: "node",
    globals: true,
    pool: "forks",
    setupFiles: ["./src/test/cwd.ts"],
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
