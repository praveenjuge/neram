import { createFileRoute } from "@tanstack/react-router"

import { getSiteIndex, textResponse } from "@/lib/docs-text"

export const Route = createFileRoute("/index.mdx")({
  server: {
    handlers: {
      GET: () => textResponse(getSiteIndex(), "text/markdown"),
    },
  },
})
