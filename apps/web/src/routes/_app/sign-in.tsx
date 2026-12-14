import { useSendEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { api } from "@neram/convex/api";
import {
  AuthCard,
  AuthSpinner,
  CheckEmail,
  FormError,
  useRedirectWhenSignedIn,
} from "@/components/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authErrorMessage, rememberAfterAuth, safeRedirect } from "@/lib/auth";
import { authSearch } from "@/lib/auth-search";

export const Route = createFileRoute("/_app/sign-in")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Sign in — Neram" }] }),
  component: SignInPage,
});

/**
 * The one sign-in page. It emails a link; opening the link signs in the
 * account that owns the address, or creates one.
 */
function SignInPage() {
  const search = Route.useSearch();
  const destination = safeRedirect(search.redirect);
  const signedIn = useRedirectWhenSignedIn(destination);
  const { sendMagicLink, pending } = useSendEmailMagicLink(api.auth);
  const [email, setEmail] = useState(search.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    setError(null);
    rememberAfterAuth(destination);
    const result = await sendMagicLink({ email: address });
    if (result.success) {
      setSentTo(address);
    } else {
      setError(authErrorMessage(result.userError));
    }
  }

  if (signedIn) {
    return <AuthSpinner />;
  }
  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        onBack={() => setSentTo(null)}
        onResend={async () => {
          const result = await sendMagicLink({ email: sentTo });
          if (!result.success) {
            setError(authErrorMessage(result.userError));
          }
        }}
        what="a sign-in link"
      />
    );
  }

  return (
    <AuthCard
      description="Enter your email and we’ll send you a link. New to Neram? The link creates your account."
      title="Sign in to Neram"
    >
      <form className="grid gap-4" onSubmit={(event) => void onSubmit(event)}>
        <div className="grid gap-2">
          <Label htmlFor="auth-email">Email</Label>
          <Input
            autoComplete="email"
            autoFocus
            id="auth-email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            required
            type="email"
            value={email}
          />
        </div>
        <FormError message={error} />
        <Button disabled={pending || !email.trim()} type="submit">
          {pending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>
    </AuthCard>
  );
}
