import { defineConfig } from "vite-plus";

export default defineConfig({
  // The CLI and the library entry points. Declarations come from tsrs, the
  // type checker Vite+ ships.
  pack: {
    entry: ["src/cli.ts", "src/agent.ts", "src/auth.ts", "src/mcp.ts", "src/session.ts"],
    dts: { generator: "tsrs" },
  },
});
