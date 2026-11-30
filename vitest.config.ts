import { defineConfig } from "vitest/config";

// Protocol §3.0.4: at most 2 workers on the shared PC.
export default defineConfig({
  test: {
    projects: [
      "packages/*/vitest.config.ts",
      "apps/*/vitest.config.ts",
      "scripts/vitest.config.ts",
    ],
    maxWorkers: 2,
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts", "apps/*/src/**/*.ts"],
      // Vendored third-party code is covered upstream and pinned by hash (ADR 0011).
      exclude: ["**/*.test.ts", "**/*.d.ts", "**/test/**", "packages/*/src/vendor/**"],
      reporter: ["text-summary", "json-summary"],
      // SPEC R14: line, statement and function coverage gate. Domain = engine rules, core
      // adapters and the operations use case; total = everything under src. Branch coverage is
      // reported but gated lower (it counts every `??` default), see ADR 0006.
      thresholds: {
        lines: 80,
        statements: 80,
        functions: 80,
        branches: 75,
        "packages/engine/src/engine/**": { lines: 90, statements: 90, functions: 90, branches: 80 },
        "packages/core/src/**": { lines: 90, statements: 90, functions: 90, branches: 80 },
        "packages/module-operations/src/**": {
          lines: 90,
          statements: 90,
          functions: 90,
          branches: 80,
        },
        "packages/module-sales/src/**": { lines: 90, statements: 90, functions: 90, branches: 80 },
        "packages/module-purchasing/src/**": {
          lines: 90,
          statements: 90,
          functions: 90,
          branches: 80,
        },
        "packages/module-processes/src/**": {
          lines: 90,
          statements: 90,
          functions: 90,
          branches: 80,
        },
        "packages/module-questions/src/**": {
          lines: 90,
          statements: 90,
          functions: 90,
          branches: 80,
        },
        "packages/module-onboarding/src/**": {
          lines: 90,
          statements: 90,
          functions: 90,
          branches: 80,
        },
      },
    },
  },
});
