import { Link } from "@tanstack/react-router"

import {
  AuthCard,
  AuthSpinner,
  useRedirectWhenSignedIn,
} from "@/components/auth-card"
import {
  afterAuthDestination,
  authErrorMessage,
  forgetAfterAuth,
} from "@/lib/auth"

type LinkState =
  | { status: "loading" }
  | { status: "complete" }
  | { status: "error"; userError: { error: string } }

/**
 * The page an emailed sign-in link opens. It waits for the session, then
 * goes where the person was headed before they asked for the email.
 */
export function AuthLinkResult({
  state,
  failedTitle,
  onSignedIn,
}: {
  state: LinkState
  failedTitle: string
  onSignedIn?: () => void
}) {
  const signedIn = useRedirectWhenSignedIn(afterAuthDestination(), () => {
    forgetAfterAuth()
    onSignedIn?.()
  })
  if (state.status === "error" && !signedIn) {
    return (
      <AuthCard
        description={authErrorMessage(state.userError)}
        footer={
          <Link
            className="text-foreground underline-offset-4 hover:underline"
            to="/sign-in"
          >
            Back to sign in
          </Link>
        }
        title={failedTitle}
      />
    )
  }
  return <AuthSpinner />
}

export function linkCodeSearch(search: Record<string, unknown>) {
  return { code: typeof search.code === "string" ? search.code : "" }
}
