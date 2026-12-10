import { ConvexError } from "convex/values"

import type { Doc, Id } from "./_generated/dataModel"
import type { MutationCtx, QueryCtx } from "./_generated/server"
import { currentUser, displayName, isConvexAuthIssuer, userKey } from "./users"

export type Actor = {
  subject: string
  userId: string
  name: string
  email?: string
  organizationId: string
}

function stringClaim(identity: object, key: string) {
  const value = (identity as Record<string, unknown>)[key]
  return typeof value === "string" && value.length > 0 ? value : undefined
}

function unauthenticated(): never {
  throw new ConvexError({
    code: "UNAUTHENTICATED",
    message: "Sign in required.",
  })
}

function organizationRequired(): never {
  throw new ConvexError({
    code: "ORGANIZATION_REQUIRED",
    message: "Choose a workspace and sign in again.",
  })
}

export type Caller = {
  /** The user's key: the id Neram stores for them. */
  userId: string
  name: string
  /** The name claim of a Clerk token, as the token has it. */
  tokenName?: string
  email?: string
  /** The active workspace, if the caller has one. */
  organizationId?: string
  /** Set for Convex Auth callers. */
  convexAuth?: { user: Doc<"users">; sessionId: string }
}

/**
 * The authenticated caller, from a Clerk token or a Convex Auth token.
 *
 * A Clerk token carries its active Organization. A Convex Auth token names
 * only its session, so the workspace is the one chosen for that session, or
 * else the one the user chose last.
 */
export async function caller(ctx: QueryCtx | MutationCtx): Promise<Caller> {
  const identity = await ctx.auth.getUserIdentity()
  if (!identity) unauthenticated()
  if (!isConvexAuthIssuer(identity.issuer)) {
    return {
      userId: identity.subject,
      name: identity.name ?? identity.email ?? "Someone",
      tokenName: identity.name,
      email: identity.email,
      organizationId: stringClaim(identity, "org_id"),
    }
  }
  const current = await currentUser(ctx)
  if (!current) unauthenticated()
  const { user, sessionId } = current
  const chosen = await ctx.db
    .query("sessionWorkspaces")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .unique()
  return {
    userId: userKey(user),
    name: displayName(user),
    email: user.email,
    organizationId: chosen?.organizationId ?? user.lastOrganizationId,
    convexAuth: current,
  }
}

/**
 * The authenticated caller and their required active workspace.
 */
export async function actor(ctx: QueryCtx | MutationCtx): Promise<Actor> {
  const who = await caller(ctx)
  if (!who.organizationId) organizationRequired()
  return {
    subject: who.userId,
    userId: who.userId,
    name: who.name,
    email: who.email,
    organizationId: who.organizationId,
  }
}

export type OrganizationAccess = {
  actor: Actor & { organizationId: string }
  organization: Doc<"organizations">
  membership: Doc<"organizationMembers">
}

/**
 * Resolve the active workspace and the caller's membership in it. The
 * membership row is required even when a Clerk token still has an
 * Organization claim, so a removed member loses access immediately.
 */
export async function requireOrganization(
  ctx: QueryCtx | MutationCtx
): Promise<OrganizationAccess> {
  const a = await actor(ctx)
  const organization = await ctx.db
    .query("organizations")
    .withIndex("by_organization_id", (q) =>
      q.eq("organizationId", a.organizationId)
    )
    .unique()
  if (!organization || organization.state !== "active") {
    throw new ConvexError({
      code:
        organization?.state === "deleting" ? "WORKSPACE_DELETING" : "NOT_FOUND",
      message:
        organization?.state === "deleting"
          ? "This workspace is being deleted."
          : "Workspace not found.",
    })
  }
  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization_and_user", (q) =>
      q.eq("organizationId", a.organizationId).eq("userId", a.userId)
    )
    .unique()
  if (!membership) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "You are no longer a member of this workspace.",
    })
  }
  return {
    actor: a,
    organization,
    membership,
  }
}

export async function requireOrganizationAdmin(ctx: QueryCtx | MutationCtx) {
  const access = await requireOrganization(ctx)
  if (access.membership.role !== "org:admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Workspace admin access required.",
    })
  }
  return access
}

/**
 * Resolve a task assignee from a Clerk user id, validating they're in the
 * Organization. Returns the canonical id plus the
 * authoritative display name to denormalize onto the task. Throws if the
 * user isn't part of the Organization so a task can't be assigned to a stranger.
 */
export async function resolveAssignee(
  ctx: QueryCtx | MutationCtx,
  project: Doc<"projects">,
  assigneeSubject: string
): Promise<{ subject: string; name: string }> {
  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization_and_user", (q) =>
      q
        .eq("organizationId", project.organizationId)
        .eq("userId", assigneeSubject)
    )
    .unique()
  if (!membership) {
    throw new ConvexError({
      code: "INVALID_ASSIGNEE",
      message: "Choose someone in this workspace.",
    })
  }
  return { subject: membership.userId, name: membership.displayName }
}

/**
 * Trim a required text field and enforce 1..max characters. `label` feeds the
 * error code (INVALID_<LABEL>) so each field keeps its stable client contract.
 */
export function boundedText(value: string, max: number, label: string) {
  const trimmed = value.trim()
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new ConvexError({
      code: `INVALID_${label.toUpperCase()}`,
      message: `Use 1 to ${max} characters.`,
    })
  }
  return trimmed
}

export type ProjectRole = "org:admin" | "org:member"

export type ProjectAccess = {
  project: Doc<"projects">
  actor: Actor
  role: ProjectRole
  isAdmin: boolean
}

/**
 * Resolve project access exclusively through the active Organization.
 */
export async function requireProjectAccess(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">
): Promise<ProjectAccess> {
  const access = await requireOrganization(ctx)
  const project = await ctx.db.get(projectId)
  if (
    !project ||
    project.organizationId !== access.organization.organizationId
  ) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Project not found." })
  }
  return {
    project,
    actor: access.actor,
    role: access.membership.role,
    isAdmin: access.membership.role === "org:admin",
  }
}

/** Resolve a project and require Organization admin governance. */
export async function requireProjectAdmin(
  ctx: QueryCtx | MutationCtx,
  projectId: Id<"projects">
): Promise<{ project: Doc<"projects">; actor: Actor }> {
  const access = await requireOrganizationAdmin(ctx)
  const project = await ctx.db.get(projectId)
  if (
    !project ||
    project.organizationId !== access.organization.organizationId
  ) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Project not found." })
  }
  return { project, actor: access.actor }
}

export type ActivityType = Doc<"organizationActivity">["type"]

/**
 * Append one Organization activity row. All current and future members can
 * read the complete workspace history.
 */
export async function recordActivity(
  ctx: MutationCtx,
  args: {
    project: Doc<"projects">
    actor: Actor
    type: ActivityType
    taskTitle?: string
    taskId?: Id<"tasks">
    commentId?: Id<"taskComments">
    commentExcerpt?: string
    toStatus?: Doc<"tasks">["status"]
    assigneeSubject?: string
    assigneeName?: string
  }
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
  })
}

/** Write one targeted activity row without broadcasting ordinary comment work. */
export async function recordTargetedActivity(
  ctx: MutationCtx,
  args: {
    subject: string
    project: Doc<"projects">
    actor: Actor
    type: "comment.mentioned" | "comment.replied"
    taskId: Id<"tasks">
    taskTitle: string
    commentId: Id<"taskComments">
    commentExcerpt: string
  }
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
  })
}

export type TaskStatus = Doc<"tasks">["status"]

export type ProjectCounts = {
  taskCount: number
  todoCount: number
  inProgressCount: number
  doneCount: number
}

/** Maps a task status to its denormalized counter field on the project doc. */
export const statusCountField: Record<TaskStatus, keyof ProjectCounts> = {
  todo: "todoCount",
  inProgress: "inProgressCount",
  done: "doneCount",
}

/** Reads the denormalized task counts off a project document. */
export function projectCounts(project: Doc<"projects">): ProjectCounts {
  return {
    taskCount: project.taskCount,
    todoCount: project.todoCount,
    inProgressCount: project.inProgressCount,
    doneCount: project.doneCount,
  }
}
