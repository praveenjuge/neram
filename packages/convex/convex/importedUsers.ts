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
  const claimed = { ...user };
  for (const address of verifiedEmails) {
    const row = await ctx.db
      .query("clerkImports")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(address)))
      .first();
    if (!row) {
      continue;
    }
    const membership = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", row.clerkUserId))
      .first();
    const lastOrganizationId = claimed.lastOrganizationId ?? membership?.organizationId;
    const patch = {
      ...(lastOrganizationId ? { lastOrganizationId } : null),
      ...(row.clerkCreatedAt
        ? { createdAt: Math.min(claimed.createdAt, row.clerkCreatedAt) }
        : null),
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
    Object.assign(claimed, patch);
  }
  return claimed;
}
