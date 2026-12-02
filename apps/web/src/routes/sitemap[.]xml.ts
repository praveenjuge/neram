import { createFileRoute } from "@tanstack/react-router"

import { getDocsUrls } from "@/lib/docs-text"
import { SITE_URL } from "@/lib/layout.shared"

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        const lastModified = new Date().toISOString()
        const urls = [SITE_URL, ...getDocsUrls()]
          .map(
            (url) =>
              `<url>\n<loc>${url}</loc>\n<lastmod>${lastModified}</lastmod>\n</url>`
          )
          .join("\n")
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
          { headers: { "content-type": "application/xml" } }
        )
      },
    },
  },
})
