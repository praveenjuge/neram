import { docsPages, getDocsPage } from "@/lib/docs";
import type { DocsPage } from "@/lib/docs";
import { SITE_URL } from "@/lib/layout.shared";

function pageMarkdown(page: DocsPage) {
  return `# ${page.title}\nSource: ${SITE_URL}${page.path}\n\n${page.body}`;
}

export function getSiteIndex(): string {
  const header = [
    "# Neram",
    "",
    "> Projects hold all work. One optional Sprint shows people and agents what to work on now.",
    "",
  ];
  const items = docsPages.map((p) => `- [${p.title}](${SITE_URL}${p.path}): ${p.description}`);
  return [...header, ...items].join("\n") + "\n";
}

export function getFullSiteText(): string {
  const parts = [getSiteIndex()];
  for (const page of docsPages) {
    parts.push("\n" + pageMarkdown(page));
  }
  return parts.join("\n");
}

export function getDocsPageSource(splat: string): string | null {
  return getDocsPage(splat)?.body ?? null;
}

export function getDocsUrls(): Array<string> {
  return docsPages.map((page) => `${SITE_URL}${page.path}`);
}

export function textResponse(body: string | null, contentType: string) {
  if (body === null) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(body, {
    headers: { "content-type": `${contentType}; charset=utf-8` },
  });
}
