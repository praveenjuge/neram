import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { normalizeEmail } from "./emailAddress";
import { rekeyMembership } from "./migrations";

export async function claimImport(
  ctx: MutationCtx,
  user: Doc<"users">,
  verifiedEmails: Array<string>,
): Promise<Doc<"users">> {
  if (user.legacyClerkUserId) {
    return user;
  }
  for (const address of verifiedEmails) {
    const row = await ctx.db
      .query("clerkImports")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(address)))
      .first();
    if (!row) {
      continue;
    }
    const taken = await ctx.db
      .query("users")
      .withIndex("by_legacy_clerk_user_id", (q) => q.eq("legacyClerkUserId", row.clerkUserId))
      .first();
    if (taken) {
      continue;
    }
    const membership = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", row.clerkUserId))
      .first();
    const lastOrganizationId = user.lastOrganizationId ?? membership?.organizationId;
    const patch = {
      legacyClerkUserId: row.clerkUserId,
      ...(lastOrganizationId ? { lastOrganizationId } : null),
      ...(row.clerkCreatedAt ? { createdAt: row.clerkCreatedAt } : null),
      updatedAt: Date.now(),
    };
    await ctx.db.patch(user._id, patch);
    await ctx.db.delete(row._id);
    const memberships = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", row.clerkUserId))
      .take(100);
    for (const member of memberships) {
      await rekeyMembership(ctx, member, user._id);
    }
    await ctx.scheduler.runAfter(0, internal.migrations.userKeysToIds, {
      from: row.clerkUserId,
      to: user._id,
    });
    return { ...user, ...patch };
  }
  return user;
}
