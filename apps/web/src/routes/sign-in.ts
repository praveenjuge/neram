import { createFileRoute } from "@tanstack/react-router"

import { HOSTED_SIGN_IN_URL } from "@/lib/layout.shared"

// /sign-in sends people to Clerk's hosted sign-in page.
export const Route = createFileRoute("/sign-in")({
  server: {
    handlers: {
      GET: () => Response.redirect(HOSTED_SIGN_IN_URL, 307),
    },
  },
})
