import { createFileRoute } from "@tanstack/react-router"

import { getDocsPageSource, textResponse } from "@/lib/docs-text"

export const Route = createFileRoute("/docs/{$}.md")({
  server: {
    handlers: {
      GET: ({ params }) =>
        textResponse(getDocsPageSource(params._splat ?? "", "md"), "text/markdown"),
    },
  },
})
