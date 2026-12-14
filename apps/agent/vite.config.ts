import { defineConfig } from "vite-plus";

import packageJson from "./package.json" with { type: "json" };

const define = { __NERAM_VERSION__: JSON.stringify(packageJson.version) };

export default defineConfig({
  define,
  pack: {
    entry: ["src/cli.ts", "src/agent.ts", "src/auth.ts", "src/mcp.ts", "src/session.ts"],
    dts: { generator: "tsrs" },
    define,
  },
  run: {
    tasks: {
      build: { command: "vp pack" },
      test: { command: "vp test run" },
    },
  },
});
