import { defineConfig } from "vitest/config";

// Protocol §3.0.4: at most 2 workers on the shared PC.
export default defineConfig({
  test: {
    projects: ["packages/*/vitest.config.ts", "apps/*/vitest.config.ts"],
    maxWorkers: 2,
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts", "apps/*/src/**/*.ts"],
      exclude: ["**/*.test.ts", "**/*.d.ts", "**/test/**"],
      reporter: ["text-summary", "json-summary"],
    },
  },
});
