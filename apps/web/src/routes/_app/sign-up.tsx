import { useSignUpWithEmailPassword } from "@convex-dev/auth/methods/email-password/react"
import { createFileRoute, Link } from "@tanstack/react-router"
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

export const Route = createFileRoute("/_app/sign-up")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Create an account — Neram" }] }),
  component: SignUpPage,
})

function SignUpPage() {
  const search = Route.useSearch()
  const destination = safeRedirect(search.redirect)
  const signedIn = useRedirectWhenSignedIn(destination)
  const { signUp, pending } = useSignUpWithEmailPassword(api.auth)
  const [email, setEmail] = useState(search.email ?? "")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const address = email.trim()
    rememberAfterAuth(destination)
    const result = await signUp({ email: address, password })
    if (result.success) setSentTo(address)
    else setError(authErrorMessage(result.userError))
  }

  if (signedIn) return <AuthSpinner />
  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        onBack={() => setSentTo(null)}
        what="a link to confirm your email"
      />
    )
  }

  return (
    <AuthCard
      footer={
        <>
          Have an account?{" "}
          <Link
            className="text-foreground underline-offset-4 hover:underline"
            search={search}
            to="/sign-in"
          >
            Sign in
          </Link>
        </>
      }
      title="Create your account"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="sign-up-email">Email</Label>
          <Input
            autoComplete="email"
            autoFocus
            id="sign-up-email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            required
            type="email"
            value={email}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sign-up-password">Password</Label>
          <Input
            autoComplete="new-password"
            id="sign-up-password"
            minLength={10}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 10 characters"
            required
            type="password"
            value={password}
          />
        </div>
        <FormError message={error} />
        <Button disabled={pending || !email.trim() || !password} type="submit">
          {pending ? "Creating…" : "Create account"}
        </Button>
      </form>
    </AuthCard>
  )
}
