import { readFileSync } from "node:fs"

import { defineConfig } from "vite-plus"

// Convex functions run in an edge-like runtime, so we test them with the
// edge-runtime environment. `convex-test` must be inlined so its ESM is
// transformed by Vite. A dedicated config keeps the app's Vite plugins
// (router/react) out of the backend test run.
export default defineConfig({
  plugins: [
    {
      // Convex Auth's password hashing imports `.wasm` files as compiled
      // `WebAssembly.Module`s, the way the Convex bundler loads them.
      name: "wasm-module",
      enforce: "pre",
      load(id) {
        if (!id.endsWith(".wasm")) return null
        const base64 = readFileSync(id).toString("base64")
        return (
          `const bytes = Uint8Array.from(atob(${JSON.stringify(base64)}), (c) => c.charCodeAt(0));\n` +
          `export default new WebAssembly.Module(bytes);\n`
        )
      },
    },
  ],
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    environment: "edge-runtime",
    include: ["convex/**/*.test.ts"],
    server: {
      deps: {
        inline: [
          "convex-test",
          "@convex-dev/auth",
          "@convex-dev/rate-limiter",
          "@convex-dev/batch-worker",
          "password-hash-wasm",
        ],
      },
    },
  },
})
