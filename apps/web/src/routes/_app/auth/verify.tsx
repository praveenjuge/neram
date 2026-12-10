import { useCompleteSignUpWithEmailPassword } from "@convex-dev/auth/methods/email-password/react"
import { createFileRoute } from "@tanstack/react-router"

import { api } from "@neram/convex/api"
import { AuthLinkResult, linkCodeSearch } from "@/components/auth-link-page"

export const Route = createFileRoute("/_app/auth/verify")({
  validateSearch: linkCodeSearch,
  head: () => ({ meta: [{ title: "Confirming your email — Neram" }] }),
  component: VerifyPage,
})

function VerifyPage() {
  const { code } = Route.useSearch()
  const state = useCompleteSignUpWithEmailPassword(api.auth, {
    emailCode: code,
  })
  return (
    <AuthLinkResult failedTitle="Couldn’t confirm your email" state={state} />
  )
}
