import path from "node:path";
import { defineConfig } from "vite";

/** `make serve` bundles the local server so plain `node` can run it (engine uses the `@` alias). */
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "../../packages/engine/src") },
  },
  ssr: { noExternal: true, target: "node" },
  build: {
    ssr: path.resolve(import.meta.dirname, "src/main.ts"),
    outDir: path.resolve(import.meta.dirname, "../../.build/api"),
    emptyOutDir: true,
    minify: false,
    rollupOptions: { output: { entryFileNames: "server.mjs" } },
  },
});
