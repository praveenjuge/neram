import { createFileRoute, redirect } from "@tanstack/react-router";

import { authSearch } from "@/lib/auth-search";

export const Route = createFileRoute("/_app/sign-up")({
  validateSearch: authSearch,
  beforeLoad: ({ search }) => {
    redirect({ to: "/sign-in", search, replace: true, throw: true });
  },
});
