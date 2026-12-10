import { useCompleteSignUpWithEmailPassword } from "@convex-dev/auth/methods/email-password/react"
import { createFileRoute } from "@tanstack/react-router"
import { useMutation } from "convex/react"

import { api } from "@neram/convex/api"
import { AuthLinkResult, linkCodeSearch } from "@/components/auth-link-page"
import { takePendingName } from "@/lib/auth"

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
  const updateName = useMutation(api.users.updateName)
  return (
    <AuthLinkResult
      failedTitle="Couldn’t confirm your email"
      onSignedIn={() => {
        const name = takePendingName()
        if (name) void updateName({ name }).catch(() => undefined)
      }}
      state={state}
    />
  )
}
