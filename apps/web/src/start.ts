import { clerkMiddleware } from "@clerk/tanstack-react-start/server"
import { createMiddleware, createStart } from "@tanstack/react-start"

import { needsClerk } from "@/lib/clerk-scope"

const clerk = clerkMiddleware()

// This module also runs in the browser, where the build strips `.server()`
// handlers, so only look up Clerk's handler inside the server callback.
const workspaceAuth = createMiddleware().server((args) => {
  if (!needsClerk(new URL(args.request.url).pathname)) return args.next()
  const handler = clerk.options.server
  if (!handler) throw new Error("clerkMiddleware() has no server handler")
  return handler(args)
})

export const startInstance = createStart(() => ({
  requestMiddleware: [workspaceAuth],
}))
