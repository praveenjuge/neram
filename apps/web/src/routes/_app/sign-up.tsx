import { createFileRoute, redirect } from "@tanstack/react-router";

import { authSearch } from "@/lib/auth-search";

// Sign-up and sign-in are one page now; old links land there.
export const Route = createFileRoute("/_app/sign-up")({
  validateSearch: authSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/sign-in", search, replace: true });
  },
});
