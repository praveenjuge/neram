export function workspaceHref(slug: string, path = "/tasks") {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug)) {
    return "/";
  }
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `/w/${slug}${suffix}`;
}

type WorkspaceSummary = {
  organizationId: string;
  slug: string;
  active: boolean;
};

export type WorkspaceGateState =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "ready"; organizationId: string }
  | { kind: "activate"; organizationId: string }
  | { kind: "switched"; organizationId: string };

/**
 * What the workspace page should do. The session has one active workspace,
 * so a page opens its workspace once; if another tab then switches the
 * session away, the page asks before switching back, instead of the two tabs
 * taking turns.
 */
export function workspaceGateState(
  workspaces: Array<WorkspaceSummary> | undefined,
  slug: string,
  activatedId: string | null,
): WorkspaceGateState {
  if (workspaces === undefined) {
    return { kind: "loading" };
  }
  const match = workspaces.find((workspace) => workspace.slug === slug);
  if (!match) {
    return { kind: "missing" };
  }
  const { organizationId } = match;
  if (match.active) {
    return { kind: "ready", organizationId };
  }
  if (activatedId === organizationId) {
    return { kind: "switched", organizationId };
  }
  return { kind: "activate", organizationId };
}
