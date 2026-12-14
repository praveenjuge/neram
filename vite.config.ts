import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

// Written by tools (Convex codegen, TanStack Router, the skills CLI, which
// checks file hashes), so they stay as the tools write them.
const generated = [
  "apps/web/src/routeTree.gen.ts",
  "packages/convex/convex/_generated/**",
  ".agents/**",
  "skills-lock.json",
];

export default defineConfig({
  // Lets `vp dev`, `vp build`, `vp preview` and `vp pack` run from the root.
  defaultPackage: {
    dev: "./apps/web",
    build: "./apps/web",
    preview: "./apps/web",
    pack: "./apps/agent",
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [...cloudflare.ignorePatterns, ...generated],
    options: { typeAware: true, typeCheck: true },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
    },
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: generated,
    sortTailwindcss: {
      stylesheet: "apps/web/src/styles/globals.css",
      functions: ["cn", "cva"],
    },
  },
});
