import { createFileRoute, redirect } from "@tanstack/react-router";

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
