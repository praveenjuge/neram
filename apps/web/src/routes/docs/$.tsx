import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookText,
  FileText,
  LifeBuoy,
  Lightbulb,
  Lock,
  Plug,
  Scale,
  Terminal,
} from "vadivam-react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { SITE_URL } from "@/lib/layout.shared";
import { cn } from "@/lib/utils";

/** Just the parts of a docs page the previous/next links need. */
function link(page: { slug: string; title: string } | undefined) {
  return page ? { slug: page.slug, title: page.title } : undefined;
}

export const Route = createFileRoute("/docs/$")({
  // The pages and the Markdown renderer load only here, so they stay out of
  // the bundle every other page downloads. Prerendering puts the result in the
  // HTML, so a docs visit doesn't fetch them either.
  loader: async ({ params }) => {
    const { getDocsPage, LEGAL_SLUGS, navPages, renderMarkdown } = await import("@/lib/docs");
    const page = getDocsPage(params._splat);
    if (!page) {
      // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router's not-found is thrown, and `notFound({ throw: true })` doesn't narrow `page`
      throw notFound();
    }
    const reading = navPages.filter((p) => !LEGAL_SLUGS.includes(p.slug));
    const index = reading.findIndex((p) => p.slug === page.slug);
    return {
      slug: page.slug,
      path: page.path,
      title: page.title,
      description: page.description,
      html: renderMarkdown(page.body),
      nav: navPages.map(link).filter((p) => p !== undefined),
      prev: index > 0 ? link(reading[index - 1]) : undefined,
      next: index >= 0 ? link(reading[index + 1]) : undefined,
    };
  },
  head: ({ loaderData: page }) => {
    if (!page) {
      return {};
    }
    const url = `${SITE_URL}${page.path}`;
    return {
      meta: [
        { title: `${page.title} — Neram` },
        { name: "description", content: page.description },
        { property: "og:title", content: page.title },
        { property: "og:description", content: page.description },
        { property: "og:url", content: url },
        { property: "og:image", content: `${SITE_URL}/og.png` },
      ],
      links: [{ rel: "canonical", href: url }],
    };
  },
  component: DocsRoutePage,
});

/** One icon per page; anything new falls back to a plain page. */
const NAV_ICONS: Record<string, typeof BookOpen> = {
  index: BookOpen,
  cli: Terminal,
  mcp: Plug,
  concepts: Lightbulb,
  reference: BookText,
  support: LifeBuoy,
  privacy: Lock,
  terms: Scale,
};
const LEGAL = new Set(["privacy", "terms"]);

function splatOf(slug: string) {
  return slug === "index" ? "" : slug;
}

function DocsRoutePage() {
  const page = Route.useLoaderData();
  const { html, prev, next } = page;
  const navPages = page.nav;

  return (
    <>
      <SiteHeader themeToggle />
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
        <nav
          aria-label="Docs"
          className="flex gap-1 overflow-x-auto border-b border-border/60 px-4 py-2 md:sticky md:top-14 md:h-[calc(100svh-3.5rem)] md:w-56 md:shrink-0 md:flex-col md:gap-6 md:overflow-visible md:border-b-0 md:px-3 md:py-10"
        >
          {[
            {
              label: "Guide",
              pages: navPages.filter((p) => !LEGAL.has(p.slug)),
            },
            {
              label: "Legal",
              pages: navPages.filter((p) => LEGAL.has(p.slug)),
            },
          ].map((group) => (
            <div className="flex gap-1 md:flex-col md:gap-0.5" key={group.label}>
              <span className="hidden px-2.5 pb-1.5 text-xs font-medium text-muted-foreground/70 md:block">
                {group.label}
              </span>
              {group.pages.map((p) => {
                const Icon = NAV_ICONS[p.slug] ?? FileText;
                const active = p.slug === page.slug;
                return (
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition hover:bg-muted/60 hover:text-foreground",
                      active && "bg-muted font-medium text-foreground",
                    )}
                    key={p.slug}
                    params={{ _splat: splatOf(p.slug) }}
                    to="/docs/$"
                  >
                    <Icon
                      aria-hidden
                      className={cn(
                        "shrink-0",
                        active ? "text-foreground" : "text-muted-foreground/80",
                      )}
                      size={16}
                    />
                    {p.title}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <main className="min-w-0 flex-1 px-5 py-8 md:px-12 md:py-12">
          <article className="mx-auto max-w-3xl">
            <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
            {page.description ? (
              <p className="mt-2 text-base text-muted-foreground">{page.description}</p>
            ) : null}
            <div className="docs-prose mt-8" dangerouslySetInnerHTML={{ __html: html }} />

            {prev || next ? (
              <div className="mt-12 grid gap-3 border-t pt-6 sm:grid-cols-2">
                {prev ? (
                  <Link
                    className="group rounded-xl border p-4 transition hover:bg-muted/50"
                    params={{ _splat: splatOf(prev.slug) }}
                    to="/docs/$"
                  >
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <ArrowLeft className="size-3" /> Previous
                    </span>
                    <span className="mt-1 block text-sm font-medium">{prev.title}</span>
                  </Link>
                ) : (
                  <span className="hidden sm:block" />
                )}
                {next ? (
                  <Link
                    className="group rounded-xl border p-4 text-right transition hover:bg-muted/50"
                    params={{ _splat: splatOf(next.slug) }}
                    to="/docs/$"
                  >
                    <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
                      Next <ArrowRight className="size-3" />
                    </span>
                    <span className="mt-1 block text-sm font-medium">{next.title}</span>
                  </Link>
                ) : null}
              </div>
            ) : null}
          </article>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
