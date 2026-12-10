// Public config the `neram` CLI reads before `neram login`. Served at both
// /api/agent-config and /.well-known/neram-agent.json (the URL the CLI uses).
// The CLI signs in with a device code and needs only `convexUrl`; the Clerk
// fields stay for CLIs older than 0.5, which still sign in through Clerk.
const corsHeaders = {
  "access-control-allow-origin": "*",
}

function envValue(value: string | undefined) {
  if (!value) return undefined
  const trimmed = value.trim().replace(/^"(.*)"$/, "$1")
  return trimmed.length > 0 ? trimmed : undefined
}

export function agentConfigOptions() {
  return new Response(null, { headers: corsHeaders, status: 204 })
}

export function agentConfigGet() {
  const body = {
    clerkFrontendApiUrl: envValue(
      process.env.NERAM_CLERK_FRONTEND_API_URL ??
        process.env.CLERK_FRONTEND_API_URL
    ),
    convexUrl: envValue(
      process.env.NERAM_CONVEX_URL ?? import.meta.env.VITE_CONVEX_URL
    ),
    oauthClientId: envValue(process.env.NERAM_CLERK_OAUTH_CLIENT_ID),
  }

  if (!body.convexUrl) {
    return Response.json(
      { error: "Neram agent config is incomplete." },
      { headers: corsHeaders, status: 500 }
    )
  }

  return Response.json(body, {
    headers: {
      ...corsHeaders,
      "cache-control": "public, max-age=300",
    },
  })
}
