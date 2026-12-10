import { useAuthActions } from "@convex-dev/auth/react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useConvexAuth, useMutation, useQuery } from "convex/react"
import { type ReactNode, useState } from "react"

import { api } from "@neram/convex/api"
import { AuthCard, AuthSpinner, FormError } from "@/components/auth-card"
import { Button } from "@/components/ui/button"
import { messageFromError } from "@/lib/errors"
import { workspaceHref } from "@/lib/workspace"

export const Route = createFileRoute("/_app/invite")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  head: () => ({ meta: [{ title: "Join a workspace — Neram" }] }),
  component: InvitePage,
})

const linkClass = "text-foreground underline-offset-4 hover:underline"

function InvitePage() {
  const { token } = Route.useSearch()
  const invitation = useQuery(
    api.workspaces.invitation,
    token ? { token } : "skip"
  )
  const { isAuthenticated, isLoading } = useConvexAuth()

  if (token && (invitation === undefined || isLoading)) return <AuthSpinner />
  if (!token || invitation === null || invitation === undefined) {
    return (
      <AuthCard
        description="This invitation link isn’t valid. Ask for a new one."
        footer={
          <Link className={linkClass} to="/w">
            Go to your workspaces
          </Link>
        }
        title="Invitation not found"
      />
    )
  }
  if (invitation.status !== "pending") {
    const why = {
      accepted: "This invitation was already used.",
      revoked: "This invitation was withdrawn.",
      expired: "This invitation has expired. Ask for a new one.",
    }[invitation.status]
    return (
      <AuthCard
        description={why}
        footer={
          <Link className={linkClass} to="/w">
            Go to your workspaces
          </Link>
        }
        title={`Join ${invitation.workspaceName}`}
      />
    )
  }

  const role = invitation.role === "org:admin" ? "an admin" : "a member"
  const description = (
    <>
      You’re invited to join as {role}. The invitation is for{" "}
      <span className="text-foreground">{invitation.email}</span>.
    </>
  )
  const here = `/invite?token=${encodeURIComponent(token)}`

  if (!isAuthenticated) {
    return (
      <AuthCard
        description={description}
        title={`Join ${invitation.workspaceName}`}
      >
        <Button asChild>
          <Link
            search={{ redirect: here, email: invitation.email }}
            to="/sign-in"
          >
            Sign in to accept
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link
            search={{ redirect: here, email: invitation.email }}
            to="/sign-up"
          >
            Create an account
          </Link>
        </Button>
      </AuthCard>
    )
  }
  return (
    <AcceptInvitation
      description={description}
      email={invitation.email}
      here={here}
      token={token}
      workspaceName={invitation.workspaceName}
    />
  )
}

function AcceptInvitation({
  token,
  workspaceName,
  email,
  description,
  here,
}: {
  token: string
  workspaceName: string
  email: string
  description: ReactNode
  here: string
}) {
  const accept = useMutation(api.workspaces.acceptInvitation)
  const { signOut } = useAuthActions()
  const navigate = useNavigate()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onAccept() {
    setWorking(true)
    setError(null)
    try {
      const { slug } = await accept({ token })
      await navigate({ href: workspaceHref(slug), replace: true })
    } catch (reason) {
      setError(messageFromError(reason, "Could not accept the invitation."))
      setWorking(false)
    }
  }

  async function onSwitchAccount() {
    await signOut()
    await navigate({
      to: "/sign-in",
      search: { redirect: here, email },
      replace: true,
    })
  }

  return (
    <AuthCard description={description} title={`Join ${workspaceName}`}>
      <FormError message={error} />
      <Button disabled={working} onClick={() => void onAccept()}>
        {working ? "Joining…" : "Accept invitation"}
      </Button>
      <Button
        onClick={() => void onSwitchAccount()}
        type="button"
        variant="ghost"
      >
        Use a different account
      </Button>
    </AuthCard>
  )
}
