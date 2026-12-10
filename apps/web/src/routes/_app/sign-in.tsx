import { useSendEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/react"
import { useSignInWithEmailPassword } from "@convex-dev/auth/methods/email-password/react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { Mail } from "lucide-react"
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

export const Route = createFileRoute("/_app/sign-in")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Sign in — Neram" }] }),
  component: SignInPage,
})

function SignInPage() {
  const search = Route.useSearch()
  const destination = safeRedirect(search.redirect)
  const signedIn = useRedirectWhenSignedIn(destination)
  const { signIn, pending } = useSignInWithEmailPassword(api.auth)
  const { sendMagicLink, pending: sending } = useSendEmailMagicLink(api.auth)
  const [email, setEmail] = useState(search.email ?? "")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const result = await signIn({ email: email.trim(), password })
    if (result.status === "error") setError(authErrorMessage(result.userError))
  }

  async function onMagicLink() {
    const address = email.trim()
    if (!address) {
      setError("Enter your email first.")
      return
    }
    setError(null)
    rememberAfterAuth(destination)
    const result = await sendMagicLink({ email: address })
    if (result.success) setSentTo(address)
    else setError(authErrorMessage(result.userError))
  }

  if (signedIn) return <AuthSpinner />
  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        onBack={() => setSentTo(null)}
        what="a sign-in link"
      />
    )
  }

  return (
    <AuthCard
      description="Used Neram before? Email yourself a sign-in link. Your workspaces are waiting."
      footer={
        <>
          New to Neram?{" "}
          <Link
            className="text-foreground underline-offset-4 hover:underline"
            search={search}
            to="/sign-up"
          >
            Create an account
          </Link>
        </>
      }
      title="Sign in to Neram"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="sign-in-email">Email</Label>
          <Input
            autoComplete="email"
            autoFocus
            id="sign-in-email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            required
            type="email"
            value={email}
          />
        </div>
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="sign-in-password">Password</Label>
            <Link
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              search={{ ...search, email: email.trim() || undefined }}
              to="/forgot-password"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            autoComplete="current-password"
            id="sign-in-password"
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            value={password}
          />
        </div>
        <FormError message={error} />
        <Button disabled={pending || !email.trim() || !password} type="submit">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or
          <span className="h-px flex-1 bg-border" />
        </div>
        <Button
          disabled={sending}
          onClick={() => void onMagicLink()}
          type="button"
          variant="outline"
        >
          <Mail /> {sending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>
    </AuthCard>
  )
}
