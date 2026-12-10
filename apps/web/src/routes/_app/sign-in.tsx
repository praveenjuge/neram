import { createFileRoute, Link } from "@tanstack/react-router"

import { EmailLinkForm } from "@/components/email-link-form"
import { authSearch } from "@/lib/auth-search"

export const Route = createFileRoute("/_app/sign-in")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Sign in — Neram" }] }),
  component: SignInPage,
})

function SignInPage() {
  const search = Route.useSearch()
  return (
    <EmailLinkForm
      description="We’ll email you a link to sign in."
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
      search={search}
      title="Sign in to Neram"
    />
  )
}
