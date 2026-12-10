import { useAuthActions } from "@convex-dev/auth/react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryWithStatus } from "@/lib/query"
import { ChevronRight } from "lucide-react"
import { useEffect } from "react"

import { api } from "@neram/convex/api"
import { AuthCard, AuthSpinner } from "@/components/auth-card"
import { Protected } from "@/components/app-shell"
import {
  CreateWorkspaceForm,
  WorkspaceMark,
} from "@/components/create-workspace"
import { workspaceHref } from "@/lib/workspace"

export const Route = createFileRoute("/_app/w/")({
  head: () => ({ meta: [{ title: "Workspaces — Neram" }] }),
  component: WorkspacesPage,
})

function WorkspacesPage() {
  return (
    <Protected>
      <WorkspacePicker />
    </Protected>
  )
}

/** Opens the session's workspace, or lets the person pick or create one. */
function WorkspacePicker() {
  // A saved active workspace is enough to move on; the workspace page checks
  // it again. Anything else waits for the live list.
  const { data: savedOrLive, fresh } = useQueryWithStatus(
    api.workspaces.listMine
  )
  const workspaces = fresh ? savedOrLive : undefined
  const me = useQuery(api.users.me)
  const { signOut } = useAuthActions()
  const navigate = useNavigate()
  const active = savedOrLive?.find((workspace) => workspace.active)

  useEffect(() => {
    if (active)
      void navigate({ href: workspaceHref(active.slug), replace: true })
  }, [active, navigate])

  if (workspaces === undefined || active) return <AuthSpinner />

  const footer = (
    <>
      {me?.email ? <>Signed in as {me.email}. </> : null}
      <button
        className="text-foreground underline-offset-4 hover:underline"
        onClick={() =>
          void signOut().then(() => navigate({ to: "/", reloadDocument: true }))
        }
        type="button"
      >
        Sign out
      </button>
    </>
  )

  if (workspaces.length === 0) {
    return (
      <AuthCard
        description="A workspace holds your team’s projects and tasks. You can invite people next."
        footer={footer}
        title="Create your workspace"
      >
        <CreateWorkspaceForm autoFocus />
      </AuthCard>
    )
  }

  return (
    <AuthCard footer={footer} title="Choose a workspace">
      <ul className="grid gap-1">
        {workspaces.map((workspace) => (
          <li key={workspace.organizationId}>
            <Link
              className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-muted"
              params={{ organizationSlug: workspace.slug }}
              to="/w/$organizationSlug/sprints"
            >
              <WorkspaceMark name={workspace.name} />
              <span className="min-w-0 flex-1 truncate font-medium">
                {workspace.name}
              </span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      <details className="group grid gap-3">
        <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
          Create another workspace
        </summary>
        <div className="pt-3">
          <CreateWorkspaceForm />
        </div>
      </details>
    </AuthCard>
  )
}
