import { Link, useParams } from "@tanstack/react-router"
import { useMutation } from "convex/react"
import { useQuery } from "convex-helpers/react/cache"
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"

import { api } from "@neram/convex/api"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { messageFromError } from "@/lib/errors"
import { workspaceGateState } from "@/lib/workspace"

function LoadingWorkspace() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <Spinner className="size-6 text-muted-foreground" />
    </main>
  )
}

function WorkspaceMessage({
  title,
  message,
  children,
}: {
  title: string
  message: string
  children: ReactNode
}) {
  return (
    <main className="grid min-h-svh place-items-center p-6 text-center">
      <div className="grid max-w-sm gap-3">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
        {children}
      </div>
    </main>
  )
}

/**
 * Opens the workspace named in the URL for this session, so every query on
 * the page reads that workspace.
 */
export function WorkspaceGate({ children }: { children: ReactNode }) {
  const slug = useParams({ strict: false }).organizationSlug ?? ""
  const workspaces = useQuery(api.workspaces.listMine)
  const setActive = useMutation(api.workspaces.setActive)
  const [activatedId, setActivatedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [switching, setSwitching] = useState(false)
  const inFlight = useRef<string | null>(null)
  const state = workspaceGateState(workspaces, slug, activatedId)

  const activate = useCallback(
    async (organizationId: string) => {
      inFlight.current = organizationId
      try {
        await setActive({ organizationId })
        setActivatedId(organizationId)
      } catch (reason) {
        setError(messageFromError(reason, "Could not open this workspace."))
      } finally {
        inFlight.current = null
      }
    },
    [setActive]
  )

  const activateId = state.kind === "activate" ? state.organizationId : null
  useEffect(() => {
    if (!activateId || inFlight.current === activateId || error) return
    void activate(activateId)
  }, [activate, activateId, error])

  if (state.kind === "missing") {
    return (
      <WorkspaceMessage
        message="It doesn’t exist, or you aren’t a member. Ask an admin to invite you."
        title="Workspace not found"
      >
        <Button asChild variant="outline">
          <Link to="/w">Your workspaces</Link>
        </Button>
      </WorkspaceMessage>
    )
  }
  if (error) {
    return (
      <WorkspaceMessage message={error} title="Workspace unavailable">
        <Button onClick={() => setError(null)} variant="outline">
          Try again
        </Button>
      </WorkspaceMessage>
    )
  }
  if (state.kind === "switched") {
    return (
      <WorkspaceMessage
        message="You opened another workspace in a different tab."
        title="Workspace switched"
      >
        <Button
          disabled={switching}
          onClick={() => {
            setSwitching(true)
            void activate(state.organizationId).finally(() =>
              setSwitching(false)
            )
          }}
        >
          Open this workspace here
        </Button>
      </WorkspaceMessage>
    )
  }
  if (state.kind !== "ready") return <LoadingWorkspace />
  return children
}
