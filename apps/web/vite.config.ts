import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite-plus";
import { defineConfig } from "vite-plus";

const docsSlugs = readdirSync("content/docs")
  .filter((file) => file.endsWith(".md"))
  .map((file) => file.slice(0, -".md".length));
const staticPages = [
  "/",
  ...docsSlugs.map((slug) => (slug === "index" ? "/docs" : `/docs/${slug}`)),
  "/llms.txt",
  "/llms-full.txt",
  "/index.md",
  "/docs.md",
  "/sitemap.xml",
  ...docsSlugs.map((slug) => `/docs/${slug}.md`),
];

const appPaths = ["/w", "/sign-in", "/sign-up", "/invite", "/device", "/auth"];

function isAppPath(path: string) {
  const pathname = path.split(/[?#]/)[0];
  return appPaths.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function serviceWorker(): Plugin {
  return {
    name: "neram-service-worker",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_, bundle) {
      const precache = Object.keys(bundle)
        .filter((file) => file.startsWith("assets/") && /\.(?:js|css)$/.test(file))
        .sort()
        .map((file) => `/${file}`);
      const source = readFileSync("service-worker.js", "utf8").replace(
        "self.__PRECACHE__",
        JSON.stringify(precache),
      );
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig(({ mode }) => ({
  // The build stays a package script: it reads VITE_*
  // values that `convex deploy` passes in, and cached tasks get a clean env.
  run: {
    tasks: {
      test: { command: "vp test run" },
    },
  },
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // Unit tests cover plain modules, so they skip the app plugins. The
  // Cloudflare plugin would otherwise run them inside workerd.
  plugins:
    mode === "test"
      ? []
      : [
          cloudflare({ viteEnvironment: { name: "ssr" } }),
          tailwindcss(),
          tanstackStart({
            // App pages are client-only, so they all share one static shell. It is
            // rendered at /device because public/_redirects sends the other app
            // paths to the shell, which does not exist yet during prerender.
            spa: {
              enabled: true,
              maskPath: "/device?code=",
              prerender: { outputPath: "/_shell", crawlLinks: false },
            },
            pages: staticPages.map((path) => ({ path })),
            prerender: {
              enabled: true,
              crawlLinks: true,
              failOnError: true,
              filter: ({ path, prerender }) =>
                !isAppPath(path) || prerender?.headers?.["X-TSS_SHELL"] === "true",
            },
          }),
          react({ compiler: true }),
          serviceWorker(),
        ],
}));
