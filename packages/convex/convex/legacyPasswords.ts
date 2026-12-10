import bcrypt from "bcryptjs"
import { v } from "convex/values"

import { components } from "./_generated/api"
import { mutation } from "./_generated/server"
import { normalizeEmail } from "./workspaces"

const MAX_FAILED_ATTEMPTS = 5
const LOCK_MS = 15 * 60 * 1000
// The password component's limits for a stored password.
const MINIMUM_LENGTH = 8
const MAXIMUM_LENGTH = 100

/**
 * Move a password imported from Clerk into the password component.
 *
 * Clerk exports bcrypt hashes, which the password component can't verify. The
 * sign-in form calls this before `signInWithEmailPassword`: when the address
 * has an imported hash and the password matches it, the password is stored in
 * the component and the hash is deleted, so the sign-in that follows works.
 * It returns nothing either way, so it tells a caller nothing about accounts,
 * and repeated wrong passwords lock the hash for a while.
 */
export const upgrade = mutation({
  args: { email: v.string(), password: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (
      args.password.length < MINIMUM_LENGTH ||
      args.password.length > MAXIMUM_LENGTH
    ) {
      return null
    }
    const row = await ctx.db
      .query("legacyPasswords")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(args.email)))
      .first()
    if (!row) return null
    const now = Date.now()
    if (row.lockedUntil !== undefined && row.lockedUntil > now) return null

    if (!bcrypt.compareSync(args.password, row.passwordHash)) {
      const failedAttempts = row.failedAttempts + 1
      await ctx.db.patch(
        row._id,
        failedAttempts >= MAX_FAILED_ATTEMPTS
          ? { failedAttempts: 0, lockedUntil: now + LOCK_MS, updatedAt: now }
          : { failedAttempts, updatedAt: now }
      )
      return null
    }

    const result = await ctx.runMutation(
      components.authPassword.public._internal_dangerous_setPassword,
      {
        userId: row.userId,
        password: args.password,
        minimumLength: MINIMUM_LENGTH,
      }
    )
    // A password the component refuses (too common, say) stays behind; the
    // user resets it by email.
    if (result.success) await ctx.db.delete(row._id)
    return null
  },
})
