import { clerkMiddleware } from "@clerk/tanstack-react-start/server"
import { createMiddleware, createStart } from "@tanstack/react-start"

const clerk = clerkMiddleware().options.server
if (!clerk) throw new Error("clerkMiddleware() has no server handler")

// Clerk only needs to see workspace pages and server functions. Keeping it off
// /mcp and the public JSON routes means their bearer tokens and CORS requests
// never go through Clerk's session handshake.
const workspaceAuth = createMiddleware().server((args) => {
  const { pathname } = new URL(args.request.url)
  const needsClerk =
    pathname === "/w" ||
    pathname.startsWith("/w/") ||
    pathname.startsWith("/_serverFn/")
  return needsClerk ? clerk(args) : args.next()
})

export const startInstance = createStart(() => ({
  requestMiddleware: [workspaceAuth],
}))
