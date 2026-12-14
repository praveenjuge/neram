import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    exclude: ["e2e/**", "node_modules/**"],
  },
});
