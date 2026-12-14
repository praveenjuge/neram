import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";

import { components } from "./_generated/api";
import { claimImport } from "./importedUsers";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";

const method = v.object({
  name: v.union(v.literal("emailMagicLink"), v.literal("emailCode")),
  profile: v.object({}),
});

/**
 * The key Neram stores for a user wherever it records one: the id a user
 * imported from Neram's former auth provider (Clerk) already had, else the
 * user's document id.
 */
export function userKey(user: Doc<"users">) {
  return user.legacyClerkUserId ?? user._id;
}

/** Neram shows people by their email; accounts have no name. */
export function displayName(user: Doc<"users">) {
  return user.email ?? "Someone";
}

/** The primary verified address, read from the email component. */
export async function primaryEmail(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
}

/** Refresh the user's copy of their primary address, and return the user. */
export async function syncEmail(ctx: MutationCtx, user: Doc<"users">) {
  const email = (await primaryEmail(ctx, user._id)) ?? undefined;
  if (email === user.email) {
    return user;
  }
  await ctx.db.patch(user._id, { email, updatedAt: Date.now() });
  return { ...user, email };
}

/** The signed-in user and their session, or null. */
export async function currentUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return null;
  }
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    return null;
  }
  const user = await ctx.db.get(userId);
  return user ? { user, sessionId: identity.subject } : null;
}

export const createUser = internalMutation({
  args: { method },
  returns: v.id("users"),
  handler: async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("users", { createdAt: now, updatedAt: now });
  },
});

export const onSignIn = internalMutation({
  args: { method, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) {
      return null;
    }
    const emails = await ctx.runQuery(components.authEmail.verifiedEmails.getEmails, {
      userId: user._id,
    });
    // An imported user is linked to their old key here, at their first sign-in.
    const linked = await claimImport(
      ctx,
      user,
      emails.map((entry) => entry.email),
    );
    await syncEmail(ctx, linked);
    return null;
  },
});

export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      userId: v.id("users"),
      userKey: v.string(),
      email: v.union(v.null(), v.string()),
    }),
  ),
  handler: async (ctx) => {
    const current = await currentUser(ctx);
    if (!current) {
      return null;
    }
    const { user } = current;
    return {
      userId: user._id,
      userKey: userKey(user),
      email: await primaryEmail(ctx, user._id),
    };
  },
});
