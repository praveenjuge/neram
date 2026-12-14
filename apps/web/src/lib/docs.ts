import { Marked } from "marked";

// Docs pages are plain Markdown files in content/docs, bundled at build time:
// Workers have no filesystem to read from.
const rawFiles = import.meta.glob<string>("/content/docs/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Sidebar order. */
const NAV_ORDER = ["index", "cli", "mcp", "concepts", "reference", "support", "privacy", "terms"];
/** Legal pages sit at the end of the sidebar, under a divider, and stay out of
 * previous/next links. */
export const LEGAL_SLUGS = ["privacy", "terms"];
const PAGE_ORDER = NAV_ORDER;

export type DocsPage = {
  /** File name without extension; `index` is the docs home. */
  slug: string;
  /** Path under the site root, e.g. `/docs` or `/docs/cli`. */
  path: string;
  title: string;
  description: string;
  /** Markdown with the frontmatter removed. */
  body: string;
  /** The file as written, frontmatter included. */
  raw: string;
};

function parse(slug: string, raw: string): DocsPage {
  const match = /^---\n([\s\S]*?)\n---\n*/.exec(raw);
  const frontmatter = match?.[1] ?? "";
  const field = (name: string) =>
    new RegExp(`^${name}:\\s*(.+)$`, "m")
      .exec(frontmatter)?.[1]
      ?.trim()
      .replace(/^(["'])(.*)\1$/, "$2") ?? "";
  return {
    slug,
    path: slug === "index" ? "/docs" : `/docs/${slug}`,
    title: field("title") || slug,
    description: field("description"),
    body: match ? raw.slice(match[0].length) : raw,
    raw,
  };
}

const pagesBySlug = new Map(
  Object.entries(rawFiles).map(([file, raw]) => {
    const slug = file.slice(file.lastIndexOf("/") + 1, -".md".length);
    return [slug, parse(slug, raw)] as const;
  }),
);

function rank(slug: string) {
  const i = PAGE_ORDER.indexOf(slug);
  return i === -1 ? PAGE_ORDER.length : i;
}

/** Every docs page, in reading order. */
export const docsPages = [...pagesBySlug.values()].sort(
  (a, b) => rank(a.slug) - rank(b.slug) || a.slug.localeCompare(b.slug),
);

/** Pages shown in the sidebar and in previous/next links. */
export const navPages = docsPages.filter((page) => NAV_ORDER.includes(page.slug));

/** Looks a page up by its splat (`""` or `index` for the docs home). */
export function getDocsPage(splat: string | undefined): DocsPage | undefined {
  const slug = (splat ?? "").replaceAll(/^\/+|\/+$/g, "") || "index";
  return pagesBySlug.get(slug);
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/[`*_~]/g, "")
    .trim()
    .replaceAll(/[^\p{L}\p{N}\s-]/gu, "")
    .replaceAll(/\s+/g, "-");
}

const markdown = new Marked({
  gfm: true,
  renderer: {
    // Give headings ids so `#section` links work.
    heading({ tokens, depth, text }) {
      const inner = this.parser.parseInline(tokens);
      return `<h${depth} id="${slugify(text)}">${inner}</h${depth}>\n`;
    },
  },
});

/** Renders a page body to HTML. The content is our own, from the repo. */
export function renderMarkdown(body: string): string {
  return markdown.parse(body, { async: false });
}
