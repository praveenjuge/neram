import { getAuthUserId } from "@convex-dev/auth/server"
import { ConvexError, v } from "convex/values"

import { components } from "./_generated/api"
import type { Doc, Id } from "./_generated/dataModel"
import { internalMutation, mutation, query } from "./_generated/server"
import type { MutationCtx, QueryCtx } from "./_generated/server"

const methodName = v.union(
  v.literal("emailPassword"),
  v.literal("emailMagicLink")
)
const method = v.object({ name: methodName, profile: v.object({}) })

/**
 * The key Neram stores for a user wherever it records one: the Clerk user id
 * of a user imported from Clerk, else the user's document id.
 */
export function userKey(user: Doc<"users">) {
  return user.legacyClerkUserId ?? user._id
}

export function displayName(user: Doc<"users">) {
  return user.name ?? user.email ?? "Someone"
}

/** The primary verified address, read from the email component. */
export async function primaryEmail(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.runQuery(
    components.authEmail.verifiedEmails.getPrimaryEmail,
    { userId }
  )
}

/** Refresh the user's copy of their primary address, and return the user. */
export async function syncEmail(ctx: MutationCtx, user: Doc<"users">) {
  const email = (await primaryEmail(ctx, user._id)) ?? undefined
  if (email === user.email) return user
  await ctx.db.patch(user._id, { email, updatedAt: Date.now() })
  return { ...user, email }
}

/** The signed-in Convex Auth user, or null. Clerk tokens give null. */
export async function currentUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity()
  if (!identity || !isConvexAuthIssuer(identity.issuer)) return null
  const userId = await getAuthUserId(ctx)
  if (userId === null) return null
  const user = await ctx.db.get(userId)
  return user ? { user, sessionId: identity.subject } : null
}

/**
 * Convex Auth access tokens are issued by the auth component, at
 * `<deployment>/components/auth`; Clerk tokens by the Clerk frontend API.
 */
export function isConvexAuthIssuer(issuer: string) {
  return issuer.replace(/\/+$/, "").endsWith("/components/auth")
}

export const createUser = internalMutation({
  args: { method },
  returns: v.id("users"),
  handler: async (ctx) => {
    const now = Date.now()
    return await ctx.db.insert("users", { createdAt: now, updatedAt: now })
  },
})

export const onSignIn = internalMutation({
  args: { method, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId)
    if (!user) return null
    await syncEmail(ctx, user)
    // A password sign-in, a reset, or a change has put a password in the
    // password component, so a Clerk hash left over can no longer be used.
    if (args.method.name === "emailPassword") {
      const legacy = await ctx.db
        .query("legacyPasswords")
        .withIndex("by_user", (q) => q.eq("userId", args.userId))
        .take(10)
      for (const row of legacy) await ctx.db.delete(row._id)
    }
    return null
  },
})

export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      userId: v.id("users"),
      userKey: v.string(),
      name: v.optional(v.string()),
      email: v.union(v.null(), v.string()),
    })
  ),
  handler: async (ctx) => {
    const current = await currentUser(ctx)
    if (!current) return null
    const { user } = current
    return {
      userId: user._id,
      userKey: userKey(user),
      name: user.name,
      email: await primaryEmail(ctx, user._id),
    }
  },
})

export const updateName = mutation({
  args: { name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const current = await currentUser(ctx)
    if (!current) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Sign in required.",
      })
    }
    const name = args.name.trim()
    if (name.length < 1 || name.length > 80) {
      throw new ConvexError({
        code: "INVALID_NAME",
        message: "Use 1 to 80 characters.",
      })
    }
    const now = Date.now()
    await ctx.db.patch(current.user._id, { name, updatedAt: now })
    // Members carry the name for lists and assignees.
    const memberships = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", userKey(current.user)))
      .take(100)
    for (const membership of memberships) {
      await ctx.db.patch(membership._id, { displayName: name, updatedAt: now })
    }
    return null
  },
})
