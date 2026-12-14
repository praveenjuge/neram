import { useSignInWithEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/react";
import { createFileRoute } from "@tanstack/react-router";

import { api } from "@neram/convex/api";
import { AuthLinkResult, linkCodeSearch } from "@/components/auth-link-page";

export const Route = createFileRoute("/_app/auth/magic-link")({
  validateSearch: linkCodeSearch,
  head: () => ({ meta: [{ title: "Signing in — Neram" }] }),
  component: MagicLinkPage,
});

function MagicLinkPage() {
  const { code } = Route.useSearch();
  const state = useSignInWithEmailMagicLink(api.auth, { emailCode: code });
  return <AuthLinkResult failedTitle="Couldn’t sign you in" state={state} />;
}
