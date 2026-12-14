import { defineConfig } from "vite-plus"

export default defineConfig({
  fmt: {
    endOfLine: "lf",
    semi: false,
    singleQuote: false,
    tabWidth: 2,
    trailingComma: "es5",
    printWidth: 80,
    sortPackageJson: false,
    sortTailwindcss: {
      stylesheet: "apps/web/src/styles/globals.css",
      functions: ["cn", "cva"],
    },
    ignorePatterns: [
      "node_modules/",
      "coverage/",
      ".pnpm-store/",
      "pnpm-lock.yaml",
      "package-lock.json",
      "pnpm-lock.yaml",
      "yarn.lock",
    ],
  },
})
