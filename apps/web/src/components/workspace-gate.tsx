import { Link, useParams } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { AppLayout } from "@/components/app-shell";
import { QueriesEnabledContext, useQueryWithStatus } from "@/lib/query";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { api } from "@neram/convex/api";
import { Button } from "@/components/ui/button";
import { messageFromError } from "@/lib/errors";
import { preloadProjectIcons } from "@/lib/project-icons";
import { workspaceGateState } from "@/lib/workspace";

function WorkspaceMessage({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-svh place-items-center p-6 text-center">
      <div className="grid max-w-sm gap-3">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
        {children}
      </div>
    </main>
  );
}

/**
 * Opens the workspace named in the URL for this session, so every query on
 * the page reads that workspace.
 */
/**
 * Once the page is up, fetch what the next interactions need while the
 * browser is idle: the new task dialog (C) and the project icons.
 */
function usePreloadOnIdle() {
  useEffect(() => {
    const preload = () => {
      preloadProjectIcons();
      void import("@/components/project-board/new-task-dialog");
    };
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(preload, { timeout: 3000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(preload, 1500);
    return () => clearTimeout(id);
  }, []);
}

export function WorkspaceGate({ children }: { children: ReactNode }) {
  usePreloadOnIdle();
  const slug = useParams({ strict: false }).organizationSlug ?? "";
  const signedIn = useContext(QueriesEnabledContext);
  const { data: savedOrLive, fresh } = useQueryWithStatus(api.workspaces.listMine);
  const workspaces = fresh ? savedOrLive : undefined;
  const setActive = useMutation(api.workspaces.setActive);
  const [activatedId, setActivatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const inFlight = useRef<string | null>(null);
  const state = workspaceGateState(workspaces, slug, activatedId);

  const activate = useCallback(
    async (organizationId: string) => {
      inFlight.current = organizationId;
      try {
        await setActive({ organizationId });
        setActivatedId(organizationId);
      } catch (error_) {
        setError(messageFromError(error_, "Could not open this workspace."));
      } finally {
        inFlight.current = null;
      }
    },
    [setActive],
  );

  const activateId = state.kind === "activate" ? state.organizationId : null;
  useEffect(() => {
    if (!activateId || inFlight.current === activateId || error) {
      return;
    }
    void activate(activateId);
  }, [activate, activateId, error]);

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
    );
  }
  if (error) {
    return (
      <WorkspaceMessage message={error} title="Workspace unavailable">
        <Button onClick={() => setError(null)} variant="outline">
          Try again
        </Button>
      </WorkspaceMessage>
    );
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
            setSwitching(true);
            void activate(state.organizationId).finally(() => setSwitching(false));
          }}
        >
          Open this workspace here
        </Button>
      </WorkspaceMessage>
    );
  }
  // The shell paints at once. Pages show what they saved last time until the
  // workspace is confirmed; if this browser last saw this workspace as the
  // active one, their live queries start alongside the check.
  const savedActive =
    state.kind === "loading" &&
    savedOrLive?.some((workspace) => workspace.slug === slug && workspace.active);
  const enabled = signedIn && (state.kind === "ready" || Boolean(savedActive));
  return (
    <QueriesEnabledContext.Provider value={enabled}>
      <AppLayout>{children}</AppLayout>
    </QueriesEnabledContext.Provider>
  );
}
