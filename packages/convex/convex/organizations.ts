import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { requireOrganization, requireOrganizationAdmin } from "./model";
import { getSettings } from "./sprintModel";

const role = v.union(v.literal("org:admin"), v.literal("org:member"));
const organization = v.object({
  _id: v.id("organizations"),
  _creationTime: v.number(),
  organizationId: v.string(),
  slug: v.string(),
  name: v.string(),
  state: v.union(v.literal("active"), v.literal("deleting")),
  createdAt: v.number(),
  updatedAt: v.number(),
  deletingAt: v.optional(v.number()),
  deletedAt: v.optional(v.number()),
});
const member = v.object({
  _id: v.id("organizationMembers"),
  _creationTime: v.number(),
  organizationId: v.string(),
  membershipId: v.string(),
  userId: v.string(),
  role,
  displayName: v.string(),
  email: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
});
const settings = v.object({
  sprintDuration: v.union(v.literal(1), v.literal(2), v.literal(4), v.literal("open")),
});
export const current = query({
  args: {},
  returns: v.object({
    organization,
    membership: member,
    settings: v.union(v.null(), settings),
  }),
  handler: async (ctx) => {
    const access = await requireOrganization(ctx);
    const settings = await getSettings(ctx, access.organization.organizationId);
    return {
      organization: access.organization,
      membership: access.membership,
      settings: settings ? { sprintDuration: settings.sprintDuration } : null,
    };
  },
});

export const members = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(member),
  handler: async (ctx, args) => {
    const access = await requireOrganization(ctx);
    const result = await ctx.db
      .query("organizationMembers")
      .withIndex("by_organization", (q) =>
        q.eq("organizationId", access.organization.organizationId),
      )
      .paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((row) => ({
        ...row,
        displayName: row.email ?? row.displayName,
      })),
    };
  },
});

export async function removeMemberAndDeleteEmptyWorkspace(
  ctx: MutationCtx,
  organizationId: string,
  userIds: Array<string>,
) {
  for (const userId of userIds) {
    await deleteMembership(ctx, organizationId, userId);
    await scheduleMemberCleanup(ctx, organizationId, userId);
  }
  if (!(await hasMembers(ctx, organizationId))) {
    await startWorkspaceDeletion(ctx, organizationId);
  }
}

async function deleteMembership(ctx: MutationCtx, organizationId: string, userId: string) {
  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization_and_user", (q) =>
      q.eq("organizationId", organizationId).eq("userId", userId),
    )
    .unique();
  if (membership) {
    await ctx.db.delete(membership._id);
  }
}

async function scheduleMemberCleanup(ctx: MutationCtx, organizationId: string, userId: string) {
  const now = Date.now();
  const jobId = await ctx.db.insert("organizationJobs", {
    organizationId,
    kind: "member_cleanup",
    status: "running",
    phase: "tasks",
    targetUserId: userId,
    createdAt: now,
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.organizationJobs.cleanupMember, {
    jobId,
  });
}

async function hasMembers(ctx: MutationCtx, organizationId: string) {
  const anyMember = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
    .first();
  return anyMember !== null;
}

async function startWorkspaceDeletion(ctx: MutationCtx, organizationId: string) {
  const organization = await ctx.db
    .query("organizations")
    .withIndex("by_organization_id", (q) => q.eq("organizationId", organizationId))
    .unique();
  if (!organization) {
    return;
  }
  const existing = await ctx.db
    .query("organizationJobs")
    .withIndex("by_organization_and_status", (q) =>
      q.eq("organizationId", organizationId).eq("status", "running"),
    )
    .take(20);
  if (existing.some((job) => job.kind === "workspace_deletion")) {
    return;
  }
  const now = Date.now();
  const jobId = await ctx.db.insert("organizationJobs", {
    organizationId,
    kind: "workspace_deletion",
    status: "running",
    phase: "organizationActivity",
    confirmationSlug: organization.slug,
    createdAt: now,
    updatedAt: now,
  });
  await ctx.db.patch(organization._id, {
    state: "deleting",
    deletingAt: now,
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.organizationJobs.purgeWorkspace, {
    jobId,
  });
}

export const beginDeletion = mutation({
  args: { organizationId: v.string(), slug: v.string(), confirm: v.boolean() },
  returns: v.id("organizationJobs"),
  handler: async (ctx, args) => {
    const access = await requireOrganizationAdmin(ctx);
    if (
      !args.confirm ||
      args.organizationId !== access.organization.organizationId ||
      args.slug !== access.organization.slug
    ) {
      throw new ConvexError({
        code: "CONFIRMATION_REQUIRED",
        message: "Confirm with the exact workspace ID and slug.",
      });
    }
    const now = Date.now();
    const jobId = await ctx.db.insert("organizationJobs", {
      organizationId: args.organizationId,
      kind: "workspace_deletion",
      status: "running",
      phase: "organizationActivity",
      confirmationSlug: args.slug,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(access.organization._id, {
      state: "deleting",
      deletingAt: now,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.organizationJobs.purgeWorkspace, {
      jobId,
    });
    return jobId;
  },
});
