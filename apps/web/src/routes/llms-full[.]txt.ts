import { createFileRoute } from "@tanstack/react-router";

import { getFullSiteText, textResponse } from "@/lib/docs-text";

export const Route = createFileRoute("/llms-full.txt")({
  server: {
    handlers: {
      GET: () => textResponse(getFullSiteText(), "text/plain"),
    },
  },
});
