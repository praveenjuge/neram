import { useSendEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/react"
import { useAuthActions } from "@convex-dev/auth/react"
import { createFileRoute } from "@tanstack/react-router"
import { useConvex, useMutation } from "convex/react"
import { type FormEvent, useState } from "react"

import { api } from "@neram/convex/api"
import {
  AuthCard,
  AuthSpinner,
  CheckEmail,
  FormError,
  useRedirectWhenSignedIn,
} from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { authErrorMessage, rememberAfterAuth, safeRedirect } from "@/lib/auth"
import { authSearch } from "@/lib/auth-search"
import { messageFromError } from "@/lib/errors"

export const Route = createFileRoute("/_app/sign-in")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Sign in — Neram" }] }),
  component: SignInPage,
})

/**
 * The one sign-in page. It emails a link; opening the link signs in the
 * account that owns the address, or creates one.
 */
function SignInPage() {
  const search = Route.useSearch()
  const destination = safeRedirect(search.redirect)
  const signedIn = useRedirectWhenSignedIn(destination)
  const { sendMagicLink, pending } = useSendEmailMagicLink(api.auth)
  const [email, setEmail] = useState(search.email ?? "")
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [reviewEmail, setReviewEmail] = useState<string | null>(null)
  const convex = useConvex()

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const address = email.trim()
    setError(null)
    rememberAfterAuth(destination)
    // The App Review demo account signs in with a code instead of a link.
    const isReview = await convex
      .query(api.review.isReviewEmail, { email: address })
      .catch(() => false)
    if (isReview) {
      setReviewEmail(address)
      return
    }
    const result = await sendMagicLink({ email: address })
    if (result.success) setSentTo(address)
    else setError(authErrorMessage(result.userError))
  }

  if (signedIn) return <AuthSpinner />
  if (reviewEmail) {
    return (
      <ReviewCode email={reviewEmail} onBack={() => setReviewEmail(null)} />
    )
  }
  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        onBack={() => setSentTo(null)}
        onResend={async () => {
          const result = await sendMagicLink({ email: sentTo })
          if (!result.success) setError(authErrorMessage(result.userError))
        }}
        what="a sign-in link"
      />
    )
  }

  return (
    <AuthCard
      description="Enter your email and we’ll send you a link. New to Neram? The link creates your account."
      title="Sign in to Neram"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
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
  )
}

/** The App Review demo account: sign in with the code from the review notes. */
function ReviewCode({ email, onBack }: { email: string; onBack: () => void }) {
  const signIn = useMutation(api.review.signIn)
  const { setSession } = useAuthActions()
  const [code, setCode] = useState("")
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      await setSession(await signIn({ email, code }))
    } catch (reason) {
      setError(messageFromError(reason, "That code didn’t work."))
      setWorking(false)
    }
  }

  return (
    <AuthCard
      description={`Enter the sign-in code for ${email}.`}
      title="Sign in with a code"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="review-code">Code</Label>
          <Input
            autoComplete="one-time-code"
            autoFocus
            id="review-code"
            onChange={(event) => setCode(event.target.value)}
            required
            value={code}
          />
        </div>
        <FormError message={error} />
        <Button disabled={working || !code.trim()} type="submit">
          {working ? "Signing in…" : "Sign in"}
        </Button>
        <Button onClick={onBack} type="button" variant="ghost">
          Use another email
        </Button>
      </form>
    </AuthCard>
  )
}
