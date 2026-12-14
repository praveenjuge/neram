// Public config the `neram` CLI reads before `neram login`. Served at both
// /api/agent-config and /.well-known/neram-agent.json (the URL the CLI uses).
// The CLI signs in with a device code, so it needs only `convexUrl`.
const corsHeaders = {
  "access-control-allow-origin": "*",
};

function envValue(value: string | undefined) {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim().replace(/^"(.*)"$/, "$1");
  return trimmed.length > 0 ? trimmed : undefined;
}

export function agentConfigOptions() {
  return new Response(null, { headers: corsHeaders, status: 204 });
}

export function agentConfigGet() {
  const body = {
    convexUrl: envValue(process.env.NERAM_CONVEX_URL ?? import.meta.env.VITE_CONVEX_URL),
  };

  if (!body.convexUrl) {
    return Response.json(
      { error: "Neram agent config is incomplete." },
      { headers: corsHeaders, status: 500 },
    );
  }

  return Response.json(body, {
    headers: {
      ...corsHeaders,
      "cache-control": "public, max-age=300",
    },
  });
}
