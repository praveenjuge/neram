import { createFileRoute } from "@tanstack/react-router"

const corsHeaders = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=3600",
}

// RFC 9728 OAuth 2.0 Protected Resource Metadata for the Neram MCP server.
// Advertised via WWW-Authenticate: Bearer resource_metadata="...".
function GET() {
  return Response.json(
    {
      resource: "https://neram.praveenjuge.com/mcp",
      authorization_servers: ["https://clerk.neram.praveenjuge.com"],
      bearer_methods_supported: ["header"],
      scopes_supported: [
        "workspace:read",
        "workspace:write",
        "sprint:manage",
        "admin",
      ],
      resource_documentation: "https://neram.praveenjuge.com/docs/mcp",
    },
    { headers: corsHeaders }
  )
}

function OPTIONS() {
  return new Response(null, { headers: corsHeaders, status: 204 })
}

export const Route = createFileRoute("/.well-known/oauth-protected-resource")({
  server: { handlers: { GET, OPTIONS } },
})
