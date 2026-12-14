import { defineConfig } from "vite-plus";

// Tests use this config so vite.config.ts's Cloudflare plugin, which runs code
// inside workerd, stays out of the unit tests.
export default defineConfig({});
