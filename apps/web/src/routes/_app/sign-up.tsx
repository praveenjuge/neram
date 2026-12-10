import { createFileRoute, Link } from "@tanstack/react-router"

import { EmailLinkForm } from "@/components/email-link-form"
import { authSearch } from "@/lib/auth-search"

export const Route = createFileRoute("/_app/sign-up")({
  validateSearch: authSearch,
  head: () => ({ meta: [{ title: "Create an account — Neram" }] }),
  component: SignUpPage,
})

function SignUpPage() {
  const search = Route.useSearch()
  return (
    <EmailLinkForm
      description="We’ll email you a link. Opening it creates your account."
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
      search={search}
      title="Create your account"
    />
  )
}
