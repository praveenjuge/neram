import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { readdirSync } from "node:fs";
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
            pages: staticPages.map((path) => ({ path })),
            prerender: {
              enabled: true,
              crawlLinks: true,
              failOnError: true,
              filter: ({ path }) => !isAppPath(path),
            },
          }),
          react({ compiler: true }),
        ],
}));
