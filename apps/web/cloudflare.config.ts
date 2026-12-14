import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "neram",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        invocationLogs: true,
      },
      traces: {
        enabled: true,
      },
      issues: {
        enabled: true,
      },
    },
    assets: {
      htmlHandling: "drop-trailing-slash",
    },
    domains: ["neram.praveenjuge.com"],
    env: {
      NERAM_CONVEX_URL: bindings.text("https://impartial-clam-554.convex.cloud"),
    },
  },
});
