import { createFileRoute, notFound } from "@tanstack/react-router"
import { DocsLayout } from "fumadocs-ui/layouts/docs"
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
} from "fumadocs-ui/layouts/docs/page"

import { getMDXComponents } from "@/components/mdx"
import { baseOptions, SITE_URL } from "@/lib/layout.shared"
import { source } from "@/lib/source"

export const Route = createFileRoute("/docs/$")({
  loader: ({ params }) => {
    const page = source.getPage(params._splat?.split("/").filter(Boolean))
    if (!page) throw notFound()
    return {
      slugs: page.slugs,
      title: page.data.title,
      description: page.data.description,
    }
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {}
    const { slugs, title, description = "" } = loaderData
    const url = `${SITE_URL}/docs${slugs.length ? `/${slugs.join("/")}` : ""}`
    const image = `${SITE_URL}/og/docs/${slugs.join("/") || "index"}.png`
    return {
      meta: [
        { title: `${title} — Neram` },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:image", content: image },
      ],
      links: [{ rel: "canonical", href: url }],
    }
  },
  component: DocsRoutePage,
})

function DocsRoutePage() {
  const { slugs } = Route.useLoaderData()
  const page = source.getPage(slugs)
  if (!page) throw notFound()

  const MDX = page.data.body

  return (
    <DocsLayout tree={source.getPageTree()} {...baseOptions()}>
      <DocsPage toc={page.data.toc} full={page.data.full}>
        <DocsTitle>{page.data.title}</DocsTitle>
        <DocsDescription>{page.data.description}</DocsDescription>
        <DocsBody>
          <MDX components={getMDXComponents()} />
        </DocsBody>
      </DocsPage>
    </DocsLayout>
  )
}
