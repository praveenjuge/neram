import { useCompletePasswordRecovery } from "@convex-dev/auth/methods/email-password/react"
import { createFileRoute } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"

import { api } from "@neram/convex/api"
import { AuthCard, FormError } from "@/components/auth-card"
import { AuthLinkResult, linkCodeSearch } from "@/components/auth-link-page"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { authErrorMessage } from "@/lib/auth"

export const Route = createFileRoute("/_app/auth/reset-password")({
  validateSearch: linkCodeSearch,
  head: () => ({ meta: [{ title: "Set a new password — Neram" }] }),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const { code } = Route.useSearch()
  const state = useCompletePasswordRecovery(api.auth, { emailCode: code })
  if (state.status !== "ready") {
    return (
      <AuthLinkResult
        failedTitle="Couldn’t reset your password"
        state={state}
      />
    )
  }
  return (
    <NewPasswordForm
      complete={state.completePasswordRecovery}
      pending={state.pending}
    />
  )
}

function NewPasswordForm({
  complete,
  pending,
}: {
  complete: (args: {
    newPassword: string
  }) => Promise<
    { status: "complete" } | { status: "error"; userError: { error: string } }
  >
  pending: boolean
}) {
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const result = await complete({ newPassword: password })
    if (result.status === "error") setError(authErrorMessage(result.userError))
  }

  return (
    <AuthCard
      description="Choose a password with at least 10 characters."
      title="Set a new password"
    >
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-2">
          <Label htmlFor="new-password">New password</Label>
          <Input
            autoComplete="new-password"
            autoFocus
            id="new-password"
            minLength={10}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </div>
        <FormError message={error} />
        <Button disabled={pending || !password} type="submit">
          {pending ? "Saving…" : "Save and sign in"}
        </Button>
      </form>
    </AuthCard>
  )
}
