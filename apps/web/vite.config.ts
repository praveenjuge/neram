import { cloudflare } from "@cloudflare/vite-plugin"
import tailwindcss from "@tailwindcss/vite"
import { tanstackStart } from "@tanstack/react-start/plugin/vite"
import react from "@vitejs/plugin-react"
import { fumadocsMdx } from "fumadocs-mdx/vite"
import { readdirSync } from "node:fs"
import { defineConfig } from "vite"

// Docs pages and the text dumps for agents. The dumps are server routes;
// prerendering turns all of them into static assets that Cloudflare serves
// without running the Worker.
// Package scripts and Turbo run Vite from apps/web.
const docsSlugs = readdirSync("content/docs")
  .filter((file) => file.endsWith(".mdx"))
  .map((file) => file.slice(0, -".mdx".length))
const staticPages = [
  "/",
  ...docsSlugs.map((slug) => (slug === "index" ? "/docs" : `/docs/${slug}`)),
  "/llms.txt",
  "/llms-full.txt",
  "/index.md",
  "/index.mdx",
  "/docs.md",
  "/docs.mdx",
  "/sitemap.xml",
  ...docsSlugs.flatMap((slug) => [`/docs/${slug}.md`, `/docs/${slug}.mdx`]),
]

export default defineConfig({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    fumadocsMdx(),
    tailwindcss(),
    tanstackStart({
      pages: staticPages.map((path) => ({ path })),
      prerender: {
        enabled: true,
        crawlLinks: true,
        failOnError: true,
        // The workspace at /w is client-rendered and signed-in only.
        filter: ({ path }) => path !== "/w" && !path.startsWith("/w/"),
      },
    }),
    react({ compiler: true }),
  ],
})
