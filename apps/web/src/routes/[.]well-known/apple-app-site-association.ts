import { createFileRoute } from "@tanstack/react-router";

// Apple's CDN fetches this file, so it
// must be served as JSON at this exact path with no redirect.
function GET() {
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: ["LW385M78LW.com.praveenjuge.neram"],
            components: [{ "/": "/w" }, { "/": "/w/*" }],
          },
        ],
      },
    },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}

export const Route = createFileRoute("/.well-known/apple-app-site-association")({
  server: { handlers: { GET } },
});
