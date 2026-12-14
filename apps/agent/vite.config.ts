import { defineConfig } from "vite-plus"

export default defineConfig({
  // `vp pack` builds the CLI and the library entry points into dist/. Shared
  // code goes into chunks next to them, so src/version.ts still finds
  // ../package.json from every file.
  pack: {
    entry: [
      "src/cli.ts",
      "src/agent.ts",
      "src/auth.ts",
      "src/mcp.ts",
      "src/session.ts",
    ],
    format: "esm",
    platform: "node",
    outDir: "dist",
    clean: true,
    // Keep dist/cli.js and dist/*.d.ts, the paths package.json publishes.
    fixedExtension: false,
    hash: false,
    sourcemap: false,
    dts: { generator: "tsrs" },
  },
})
