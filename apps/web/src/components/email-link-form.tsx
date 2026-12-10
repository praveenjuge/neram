import { useSendEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/react"
import { type FormEvent, type ReactNode, useState } from "react"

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
import type { AuthSearch } from "@/lib/auth-search"

/**
 * The email-only form behind sign-in and sign-up. It emails a link; opening
 * the link signs in the account that owns the address, or creates one.
 */
export function EmailLinkForm({
  search,
  title,
  description,
  footer,
}: {
  search: AuthSearch
  title: string
  description?: ReactNode
  footer: ReactNode
}) {
  const destination = safeRedirect(search.redirect)
  const signedIn = useRedirectWhenSignedIn(destination)
  const { sendMagicLink, pending } = useSendEmailMagicLink(api.auth)
  const [email, setEmail] = useState(search.email ?? "")
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const address = email.trim()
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
    <AuthCard description={description} footer={footer} title={title}>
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
