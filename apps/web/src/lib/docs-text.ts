import { SITE_URL } from "@/lib/layout.shared"
import { source } from "@/lib/source"

type DocsPage = ReturnType<typeof source.getPages>[number]

// Raw MDX bundled at build time: Workers have no filesystem to read from.
const rawFiles = import.meta.glob<string>("/content/docs/**/*.mdx", {
  query: "?raw",
  import: "default",
  eager: true,
})

/** Sidebar order (meta.json) hides legal pages from navigation, but they must
 * still appear in agent-facing text outputs. Keep the canonical order here. */
const PAGE_ORDER = [
  "index",
  "cli",
  "mcp",
  "concepts",
  "reference",
  "privacy",
  "terms",
]

function slugOf(page: DocsPage) {
  return page.slugs.length ? page.slugs.join("/") : "index"
}

function orderedPages() {
  const pages = [...source.getPages()]
  pages.sort((a, b) => {
    const ai = PAGE_ORDER.indexOf(slugOf(a))
    const bi = PAGE_ORDER.indexOf(slugOf(b))
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
  })
  return pages
}

function rawSource(page: DocsPage) {
  const raw = rawFiles[`/content/docs/${page.path}`]
  if (raw === undefined) throw new Error(`Missing docs source: ${page.path}`)
  return raw
}

function stripFrontmatter(raw: string) {
  if (!raw.startsWith("---")) return raw
  const end = raw.indexOf("\n---", 3)
  return end === -1 ? raw : raw.slice(end + 4).replace(/^\n+/, "")
}

function pageMarkdown(page: DocsPage) {
  return `# ${page.data.title}\nSource: ${SITE_URL}${page.url}\n\n${stripFrontmatter(rawSource(page))}`
}

/** `llms.txt`-style index of the whole site. */
export function getSiteIndex(): string {
  const header = [
    "# Neram",
    "",
    "> Projects hold all work. One optional Sprint keeps humans and agents focused on what matters now.",
    "",
  ]
  const items = orderedPages().map(
    (p) =>
      `- [${p.data.title}](${SITE_URL}${p.url}): ${p.data.description ?? ""}`
  )
  return [...header, ...items].join("\n") + "\n"
}

/** Full site content for LLM consumption. */
export function getFullSiteText(): string {
  const parts = [getSiteIndex()]
  for (const page of orderedPages()) {
    parts.push("\n" + pageMarkdown(page))
  }
  return parts.join("\n")
}

/** Raw `.md`/`.mdx` source of a single docs page. */
export function getDocsPageSource(
  slugKey: string,
  format: "md" | "mdx"
): string | null {
  const slug = slugKey === "" || slugKey === "index" ? [] : slugKey.split("/")
  const page = source.getPage(slug)
  if (!page) return null

  // The MDX dump keeps the original file bytes; the markdown dump drops the
  // frontmatter so the body reads standalone.
  const raw = rawSource(page)
  return format === "mdx" ? raw : stripFrontmatter(raw)
}

/** Every docs page URL, for the sitemap. */
export function getDocsUrls(): string[] {
  return orderedPages().map((page) => `${SITE_URL}${page.url}`)
}

export function textResponse(body: string | null, contentType: string) {
  if (body === null) return new Response("Not found", { status: 404 })
  return new Response(body, {
    headers: { "content-type": `${contentType}; charset=utf-8` },
  })
}
