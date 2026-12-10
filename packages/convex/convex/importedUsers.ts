import type { Doc } from "./_generated/dataModel"
import type { MutationCtx } from "./_generated/server"
import { normalizeEmail } from "./emailAddress"

// Users imported from Clerk, Neram's former auth provider. Each row in
// `clerkImports` is a user who hasn't signed in since the move. The first time
// they sign in with the same verified address, they are linked to their old
// user id, which stays their key, so everything Neram stored for them
// (members, assignees, comments, activity) stays theirs.

/**
 * Link a user to their imported user by a verified address, at sign-in.
 * Returns the user as it is now.
 */
export async function claimImport(
  ctx: MutationCtx,
  user: Doc<"users">,
  verifiedEmails: string[]
): Promise<Doc<"users">> {
  if (user.legacyClerkUserId) return user
  for (const address of verifiedEmails) {
    const row = await ctx.db
      .query("clerkImports")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(address)))
      .first()
    if (!row) continue
    const taken = await ctx.db
      .query("users")
      .withIndex("by_legacy_clerk_user_id", (q) =>
        q.eq("legacyClerkUserId", row.clerkUserId)
      )
      .first()
    if (taken) continue
    const membership = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", row.clerkUserId))
      .first()
    const lastOrganizationId =
      user.lastOrganizationId ?? membership?.organizationId
    const patch = {
      legacyClerkUserId: row.clerkUserId,
      ...(user.name || !row.name ? {} : { name: row.name }),
      ...(lastOrganizationId ? { lastOrganizationId } : {}),
      ...(row.clerkCreatedAt ? { createdAt: row.clerkCreatedAt } : {}),
      updatedAt: Date.now(),
    }
    await ctx.db.patch(user._id, patch)
    await ctx.db.delete(row._id)
    return { ...user, ...patch }
  }
  return user
}
