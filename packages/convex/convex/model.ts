import { ConvexError } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { canonicalKey, currentUser, displayName, keysOf, userKey, userKeys } from "./users";

export type Actor = {
  subject: string;
  userId: string;
  keys: Array<string>;
  name: string;
  email?: string;
  organizationId: string;
};

function unauthenticated(): never {
  throw new ConvexError({
    code: "UNAUTHENTICATED",
    message: "Sign in required.",
  });
}

function organizationRequired(): never {
  throw new ConvexError({
    code: "ORGANIZATION_REQUIRED",
    message: "Choose a workspace and sign in again.",
  });
}

export type Caller = {
  userId: string;
  keys: Array<string>;
  name: string;
  email?: string;
  organizationId?: string;
  user: Doc<"users">;
  sessionId: string;
};

export async function caller(ctx: QueryCtx | MutationCtx): Promise<Caller> {
  const current = await currentUser(ctx);
  if (!current) {
    unauthenticated();
  }
  const { user, sessionId } = current;
  const chosen = await ctx.db
    .query("sessionWorkspaces")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .unique();
  return {
    userId: userKey(user),
    keys: userKeys(user),
    name: displayName(user),
    email: user.email,
    organizationId: chosen?.organizationId ?? user.lastOrganizationId,
    user,
    sessionId,
  };
}

export async function actor(ctx: QueryCtx | MutationCtx): Promise<Actor> {
  const who = await caller(ctx);
  if (!who.organizationId) {
    organizationRequired();
  }
  return {
    subject: who.userId,
    userId: who.userId,
    keys: who.keys,
    name: who.name,
    email: who.email,
    organizationId: who.organizationId,
  };
}

export async function findMembership(
  ctx: QueryCtx | MutationCtx,
  organizationId: string,
  keys: Array<string>,
) {
  for (const key of keys) {
    const membership = await ctx.db
      .query("organizationMembers")
      .withIndex("by_organization_and_user", (q) =>
        q.eq("organizationId", organizationId).eq("userId", key),
      )
      .unique();
    if (membership) {
      return membership;
    }
  }
  return null;
}

export async function requireSignedInToWorkspace(ctx: QueryCtx | MutationCtx): Promise<void> {
  await actor(ctx);
}

export type OrganizationAccess = {
  actor: Actor & { organizationId: string };
  organization: Doc<"organizations">;
  membership: Doc<"organizationMembers">;
};

export async function requireOrganization(
  ctx: QueryCtx | MutationCtx,
): Promise<OrganizationAccess> {
  const a = await actor(ctx);
  const organization = await ctx.db
    .query("organizations")
    .withIndex("by_organization_id", (q) => q.eq("organizationId", a.organizationId))
    .unique();
  if (!organization || organization.state !== "active") {
    throw new ConvexError({
      code: organization?.state === "deleting" ? "WORKSPACE_DELETING" : "NOT_FOUND",
      message:
        organization?.state === "deleting"
          ? "This workspace is being deleted."
          : "Workspace not found.",
    });
  }
  const membership = await findMembership(ctx, a.organizationId, a.keys);
  if (!membership) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "You are no longer a member of this workspace.",
    });
  }
  return {
    actor: a,
    organization,
    membership,
  };
}

export async function requireOrganizationAdmin(ctx: QueryCtx | MutationCtx) {
  const access = await requireOrganization(ctx);
  if (access.membership.role !== "org:admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Only workspace admins can do this.",
    });
  }
  return access;
}

export async function resolveAssignee(
  ctx: QueryCtx | MutationCtx,
  project: Doc<"projects">,
  assigneeSubject: string,
): Promise<{ subject: string; keys: Array<string>; name: string }> {
  const keys = await keysOf(ctx, assigneeSubject);
  const membership = await findMembership(ctx, project.organizationId, keys);
  if (!membership) {
    throw new ConvexError({
      code: "INVALID_ASSIGNEE",
      message: "Choose someone in this workspace.",
    });
  }
  return {
    subject: await canonicalKey(ctx, membership.userId),
    keys,
    name: membership.email ?? membership.displayName,
  };
}

export type InvalidTextCode = "INVALID_NAME" | "INVALID_TITLE";

export function boundedText(value: string, max: number, code: InvalidTextCode) {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new ConvexError({
      code,
      message: `Use 1 to ${max} characters.`,
    });
  }
  return trimmed;
}

export type ProjectRole = "org:admin" | "org:member";

export type ProjectAccess = {
  project: Doc<"projects">;
  actor: Actor;
  role: ProjectRole;
  isAdmin: boolean;
};

export async function requireProjectAccess(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">,
): Promise<ProjectAccess> {
  const access = await requireOrganization(ctx);
  const project = await ctx.db.get(projectId);
  if (!project || project.organizationId !== access.organization.organizationId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Project not found." });
  }
  return {
    project,
    actor: access.actor,
    role: access.membership.role,
    isAdmin: access.membership.role === "org:admin",
  };
}

export async function requireProjectAdmin(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">,
): Promise<{ project: Doc<"projects">; actor: Actor }> {
  const access = await requireOrganizationAdmin(ctx);
  const project = await ctx.db.get(projectId);
  if (!project || project.organizationId !== access.organization.organizationId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Project not found." });
  }
  return { project, actor: access.actor };
}

export type ActivityType = Doc<"organizationActivity">["type"];

export async function recordActivity(
  ctx: MutationCtx,
  args: {
    project: Doc<"projects">;
    actor: Actor;
    type: ActivityType;
    taskTitle?: string;
    taskId?: Id<"tasks">;
    commentId?: Id<"taskComments">;
    commentExcerpt?: string;
    toStatus?: Doc<"tasks">["status"];
    assigneeSubject?: string;
    assigneeName?: string;
  },
) {
  await ctx.db.insert("organizationActivity", {
    organizationId: args.project.organizationId,
    actorUserId: args.actor.userId,
    actorName: args.actor.name,
    projectId: args.project._id,
    projectName: args.project.name,
    type: args.type,
    taskTitle: args.taskTitle,
    taskId: args.taskId,
    commentId: args.commentId,
    commentExcerpt: args.commentExcerpt,
    toStatus: args.toStatus,
    assigneeUserId: args.assigneeSubject,
    assigneeName: args.assigneeName,
    createdAt: Date.now(),
  });
}

export async function recordTargetedActivity(
  ctx: MutationCtx,
  args: {
    subject: string;
    project: Doc<"projects">;
    actor: Actor;
    type: "comment.mentioned" | "comment.replied";
    taskId: Id<"tasks">;
    taskTitle: string;
    commentId: Id<"taskComments">;
    commentExcerpt: string;
  },
) {
  await ctx.db.insert("organizationActivity", {
    organizationId: args.project.organizationId,
    actorUserId: args.actor.userId,
    actorName: args.actor.name,
    projectId: args.project._id,
    projectName: args.project.name,
    type: args.type,
    taskTitle: args.taskTitle,
    taskId: args.taskId,
    commentId: args.commentId,
    commentExcerpt: args.commentExcerpt,
    recipientUserId: args.subject,
    createdAt: Date.now(),
  });
}

export type TaskStatus = Doc<"tasks">["status"];

export type ProjectCounts = {
  taskCount: number;
  todoCount: number;
  inProgressCount: number;
  doneCount: number;
};

export const statusCountField: Record<TaskStatus, keyof ProjectCounts> = {
  todo: "todoCount",
  inProgress: "inProgressCount",
  done: "doneCount",
};

export function projectCounts(project: Doc<"projects">): ProjectCounts {
  return {
    taskCount: project.taskCount,
    todoCount: project.todoCount,
    inProgressCount: project.inProgressCount,
    doneCount: project.doneCount,
  };
}
