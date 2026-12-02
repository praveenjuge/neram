#!/usr/bin/env bun
// Renders the Open Graph images to public/og at build time (they used to be
// `next/og` routes). One image for the home page, one per docs page.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"

import { Resvg } from "@resvg/resvg-js"
import type { ReactNode } from "react"
import satori from "satori"

import { OgLogo } from "../src/lib/og-brand"

const root = resolve(import.meta.dirname, "..")
const outDir = resolve(root, "public/og")
const docsDir = resolve(root, "content/docs")
const size = { width: 1200, height: 630 }

// Geist regular, the face `next/og` drew these images with.
const fonts = [
  {
    name: "Geist",
    weight: 400 as const,
    data: readFileSync(
      resolve(root, "node_modules/@fontsource/geist/files/geist-latin-400-normal.woff")
    ),
  },
]

function frontmatter(source: string) {
  const block = /^---\n([\s\S]*?)\n---/.exec(source)?.[1] ?? ""
  const field = (key: string) =>
    new RegExp(`^${key}:\\s*(.+)$`, "m")
      .exec(block)?.[1]
      ?.trim()
      .replace(/^(["'])(.*)\1$/, "$2")
  return { title: field("title"), description: field("description") }
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxSizing: "border-box",
        padding: 64,
        fontFamily: "Geist",
        backgroundColor: "#ffffff",
        backgroundImage:
          "radial-gradient(circle at 1px 1px, rgba(0,0,0,0.06) 1px, transparent 0)",
        backgroundSize: "32px 32px",
      }}
    >
      {children}
    </div>
  )
}

function HomeImage() {
  return (
    <Frame>
      <OgLogo />
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div
          style={{
            display: "flex",
            fontSize: 76,
            fontWeight: 600,
            letterSpacing: -2,
            color: "#0a0a0a",
          }}
        >
          Work that stays where agents can find it.
        </div>
        <div style={{ display: "flex", fontSize: 32, color: "#555555" }}>
          Projects hold all work. One optional Sprint keeps humans and agents
          focused on what matters now.
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 26, color: "#888888" }}>
        neram.praveenjuge.com
      </div>
    </Frame>
  )
}

function DocsImage({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <Frame>
      <div
        style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 34 }}
      >
        <OgLogo />
        <span style={{ color: "#888888" }}>Docs</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div
          style={{
            display: "flex",
            fontSize: 72,
            fontWeight: 600,
            letterSpacing: -2,
            color: "#0a0a0a",
          }}
        >
          {title}
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#555555" }}>
          {description}
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 26, color: "#888888" }}>
        neram.praveenjuge.com/docs
      </div>
    </Frame>
  )
}

async function render(element: ReactNode, path: string) {
  const svg = await satori(element, { ...size, fonts })
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size.width } })
    .render()
    .asPng()
  const file = resolve(outDir, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, png)
}

await render(<HomeImage />, "home.png")

const docs = readdirSync(docsDir).filter((file) => file.endsWith(".mdx"))
for (const file of docs) {
  const { title = "Docs", description = "" } = frontmatter(
    readFileSync(resolve(docsDir, file), "utf8")
  )
  await render(
    <DocsImage description={description} title={title} />,
    `docs/${file.replace(/\.mdx$/, "")}.png`
  )
}

console.log(`[og] Rendered ${docs.length + 1} images to public/og`)
