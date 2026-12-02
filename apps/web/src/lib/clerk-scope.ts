/**
 * Whether a request should run through Clerk's middleware. Only workspace
 * pages and server functions need a session; keeping Clerk off /mcp and the
 * public JSON routes means their bearer tokens and CORS requests never go
 * through Clerk's handshake. The router matches paths case-insensitively, so
 * this does too.
 */
export function needsClerk(pathname: string) {
  const path = pathname.toLowerCase()
  return path === "/w" || path.startsWith("/w/") || path.startsWith("/_serverfn/")
}
