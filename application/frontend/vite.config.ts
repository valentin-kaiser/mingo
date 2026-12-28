import { defineConfig } from "vitest/config";

export default defineConfig({
  root: ".",                 // project root (where index.html is)
  server: {
    port: 5123,
  },
  build: {
    outDir: "public",        // Vite will emit prod files here
    emptyOutDir: true        // clean between builds
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    // The contrast test reads the stylesheet as text.
    css: { include: [/.+/] },
  },
});
