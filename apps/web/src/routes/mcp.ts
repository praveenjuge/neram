import { createFileRoute } from "@tanstack/react-router"
import { createConvexApi } from "neram"
import { handleFetchMcp } from "neram/mcp"
import { requireWorkspaceToken } from "neram/session"

const corsHeaders = {
  "access-control-allow-headers":
    "authorization, content-type, mcp-session-id, mcp-method, mcp-name, mcp-protocol-version",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "mcp-method, mcp-name",
}

const RESOURCE_METADATA_URL =
  "https://neram.praveenjuge.com/.well-known/oauth-protected-resource"

function unauthorized(code: string, message: string, scope?: string) {
  const challenge =
    `Bearer realm="Neram MCP", resource_metadata="${RESOURCE_METADATA_URL}"` +
    (scope ? `, scope="${scope}"` : "")
  return { challenge, payload: { error: { code, message } } }
}

function bearer(request: Request) {
  const header = request.headers.get("authorization")
  if (!header?.startsWith("Bearer ")) return null
  return header.slice("Bearer ".length).trim()
}

function withCors(response: Response) {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(corsHeaders)) {
    headers.set(key, value)
  }
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  })
}

function OPTIONS() {
  return new Response(null, { headers: corsHeaders, status: 204 })
}

// Stateless discovery probe: clients may GET the endpoint to learn the
// transport and auth model before POSTing. Never requires a token.
function GET() {
  return Response.json(
    {
      protocol: "Stateless Streamable HTTP; no session",
      negotiatedVersions: ["2025-11-25", "2025-06-18", "2025-03-26"],
      note: "Full 2026-07-28 (server/discover, MRTR, Tasks) is planned with the SDK v2 migration.",
      headers: {
        required: [],
        routing: ["Mcp-Method", "Mcp-Name"],
        version: "MCP-Protocol-Version",
      },
      authorization: {
        type: "bearer",
        token:
          "Neram access token (Convex Auth), or a Clerk OAuth id_token from CLIs before 0.5",
        resourceMetadata: RESOURCE_METADATA_URL,
      },
      tools: "POST tools/list after discovery",
    },
    { headers: corsHeaders }
  )
}

async function POST({ request }: { request: Request }) {
  const token = bearer(request)
  if (!token) {
    const { challenge, payload } = unauthorized(
      "UNAUTHENTICATED",
      "Bearer token required.",
      "workspace:read"
    )
    return Response.json(payload, {
      headers: {
        ...corsHeaders,
        "www-authenticate": challenge,
      },
      status: 401,
    })
  }
  try {
    requireWorkspaceToken(token)
  } catch (error) {
    const invalid =
      error instanceof Error && "code" in error && error.code === "AUTH_FAILED"
    const { challenge, payload } = invalid
      ? unauthorized("AUTH_FAILED", "The bearer token is not a valid JWT.")
      : unauthorized(
          "ORGANIZATION_REQUIRED",
          "Choose a Neram workspace and authorize MCP again.",
          "workspace:read"
        )
    return Response.json(payload, {
      headers: {
        ...corsHeaders,
        "www-authenticate": challenge,
      },
      status: 401,
    })
  }

  const convexUrl = process.env.NERAM_CONVEX_URL ?? import.meta.env.VITE_CONVEX_URL
  if (!convexUrl) {
    return Response.json(
      {
        error: {
          code: "MISSING_CONFIG",
          message: "NERAM_CONVEX_URL is not configured.",
        },
      },
      { headers: corsHeaders, status: 500 }
    )
  }

  return withCors(
    await handleFetchMcp(request, createConvexApi(convexUrl, token))
  )
}

export const Route = createFileRoute("/mcp")({
  server: { handlers: { GET, OPTIONS, POST } },
})
