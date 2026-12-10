import { createFileRoute, redirect } from "@tanstack/react-router"

// The project list lives in the sidebar now; old links land on Sprint.
export const Route = createFileRoute("/_app/w/$organizationSlug/dashboard")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/w/$organizationSlug/sprints",
      params,
      replace: true,
    })
  },
})
