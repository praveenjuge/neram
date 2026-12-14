import { useAuthActions } from "@convex-dev/auth/react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { getFunctionName } from "convex/server";
import type { FunctionReturnType } from "convex/server";
import type { Value } from "convex/values";
import { hasSavedSession } from "@/lib/auth";
import { useQuery, useQueryWithStatus } from "@/lib/query";
import { lastWorkspaceHref } from "@/lib/recent";
import { readSavedQuery, savedQueryKey } from "@/lib/saved-queries";
import { ChevronRight } from "vadivam-react";
import { useEffect } from "react";

import { api } from "@neram/convex/api";
import { AuthCard, AuthSpinner } from "@/components/auth-card";
import { Protected } from "@/components/app-shell";
import { CreateWorkspaceForm, WorkspaceMark } from "@/components/create-workspace";

type Workspace = FunctionReturnType<typeof api.workspaces.listMine>[number];

function isActiveWorkspace(value: Value): value is Workspace {
  return (
    typeof value === "object" &&
    value !== null &&
    "active" in value &&
    value.active === true &&
    "slug" in value &&
    typeof value.slug === "string"
  );
}

function savedActiveWorkspace() {
  if (!hasSavedSession()) {
    return undefined;
  }
  const key = savedQueryKey("_", getFunctionName(api.workspaces.listMine), {});
  const saved = readSavedQuery(key);
  return Array.isArray(saved) ? saved.find(isActiveWorkspace) : undefined;
}

export const Route = createFileRoute("/_app/w/")({
  beforeLoad: () => {
    const active = savedActiveWorkspace();
    if (active) {
      throw redirect({ href: lastWorkspaceHref(active.slug), replace: true });
    }
  },
  head: () => ({ meta: [{ title: "Workspaces — Neram" }] }),
  component: WorkspacesPage,
});

function WorkspacesPage() {
  return (
    <Protected>
      <WorkspacePicker />
    </Protected>
  );
}

function WorkspacePicker() {
  const { data: savedOrLive, fresh } = useQueryWithStatus(api.workspaces.listMine);
  const workspaces = fresh ? savedOrLive : undefined;
  const me = useQuery(api.users.me);
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const active = savedOrLive?.find((workspace) => workspace.active);

  useEffect(() => {
    if (active) {
      void navigate({ href: lastWorkspaceHref(active.slug), replace: true });
    }
  }, [active, navigate]);

  if (workspaces === undefined || active) {
    return <AuthSpinner />;
  }

  const footer = (
    <>
      {me?.email ? <>Signed in as {me.email}. </> : null}
      <button
        className="text-foreground underline-offset-4 hover:underline"
        onClick={() => void signOut().then(() => navigate({ to: "/", reloadDocument: true }))}
        type="button"
      >
        Sign Out
      </button>
    </>
  );

  if (workspaces.length === 0) {
    return (
      <AuthCard
        description="A workspace holds your team's projects and tasks. You can invite people next."
        footer={footer}
        title="Create Your Workspace"
      >
        <CreateWorkspaceForm autoFocus />
      </AuthCard>
    );
  }

  return (
    <AuthCard footer={footer} title="Choose a Workspace">
      <ul className="grid gap-1">
        {workspaces.map((workspace) => (
          <li key={workspace.organizationId}>
            <Link
              className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-muted"
              params={{ organizationSlug: workspace.slug }}
              to="/w/$organizationSlug/tasks"
            >
              <WorkspaceMark name={workspace.name} />
              <span className="min-w-0 flex-1 truncate font-medium">{workspace.name}</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      <details className="group grid gap-3">
        <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
          Create Another Workspace
        </summary>
        <div className="pt-3">
          <CreateWorkspaceForm />
        </div>
      </details>
    </AuthCard>
  );
}
