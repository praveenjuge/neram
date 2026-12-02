import { clerkMiddleware } from "@clerk/tanstack-react-start/server"
import { createMiddleware, createStart } from "@tanstack/react-start"

import { needsClerk } from "@/lib/clerk-scope"

const clerk = clerkMiddleware().options.server
if (!clerk) throw new Error("clerkMiddleware() has no server handler")

const workspaceAuth = createMiddleware().server((args) =>
  needsClerk(new URL(args.request.url).pathname) ? clerk(args) : args.next()
)

export const startInstance = createStart(() => ({
  requestMiddleware: [workspaceAuth],
}))
