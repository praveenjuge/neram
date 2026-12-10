import { useStartPasswordRecovery } from "@convex-dev/auth/methods/email-password/react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"

import { api } from "@neram/convex/api"
import { AuthCard, CheckEmail, FormError } from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { authErrorMessage, rememberAfterAuth, safeRedirect } from "@/lib/auth"
import { authSearch } from "@/lib/auth-search"

export const Route = createFileRoute("/_app/forgot-password")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Reset your password — Neram" }] }),
  component: ForgotPasswordPage,
})

function ForgotPasswordPage() {
  const search = Route.useSearch()
  const { startPasswordRecovery, pending } = useStartPasswordRecovery(api.auth)
  const [email, setEmail] = useState(search.email ?? "")
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const address = email.trim()
    rememberAfterAuth(safeRedirect(search.redirect))
    const result = await startPasswordRecovery({ email: address })
    if (result.success) setSentTo(address)
    else setError(authErrorMessage(result.userError))
  }

  if (sentTo) {
    return (
      <CheckEmail
        email={sentTo}
        onBack={() => setSentTo(null)}
        what="a link to set a new password"
      />
    )
  }

  return (
    <AuthCard
      description="We’ll email you a link to set a new password."
      footer={
        <Link
          className="text-foreground underline-offset-4 hover:underline"
          search={search}
          to="/sign-in"
        >
          Back to sign in
        </Link>
      }
      title="Reset your password"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="forgot-email">Email</Label>
          <Input
            autoComplete="email"
            autoFocus
            id="forgot-email"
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
          {pending ? "Sending…" : "Email me a link"}
        </Button>
      </form>
    </AuthCard>
  )
}
