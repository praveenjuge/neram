import { createFileRoute, redirect } from "@tanstack/react-router";

// The project list lives in the sidebar now; old links land on Tasks.
export const Route = createFileRoute("/_app/w/$organizationSlug/dashboard")({
  beforeLoad: ({ params }) => {
    redirect({
      to: "/w/$organizationSlug/tasks",
      params,
      replace: true,
      throw: true,
    });
  },
});
