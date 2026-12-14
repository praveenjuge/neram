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

export function userKey(user: Doc<"users">): string {
  return user._id;
}

export function userKeys(user: Doc<"users">): Array<string> {
  return user.legacyClerkUserId ? [user._id, user.legacyClerkUserId] : [user._id];
}

async function userByStoredKey(ctx: QueryCtx, key: string) {
  const legacy = await ctx.db
    .query("users")
    .withIndex("by_legacy_clerk_user_id", (q) => q.eq("legacyClerkUserId", key))
    .first();
  if (legacy) {
    return legacy;
  }
  const id = ctx.db.normalizeId("users", key);
  return id ? await ctx.db.get(id) : null;
}

export async function keysOf(ctx: QueryCtx, key: string): Promise<Array<string>> {
  const user = await userByStoredKey(ctx, key);
  return user ? userKeys(user) : [key];
}

export async function canonicalKey(ctx: QueryCtx, key: string): Promise<string> {
  return (await keysOf(ctx, key))[0];
}

export function displayName(user: Doc<"users">) {
  return user.email ?? "Someone";
}

export async function primaryEmail(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.runQuery(components.authEmail.verifiedEmails.getPrimaryEmail, { userId });
}

export async function syncEmail(ctx: MutationCtx, user: Doc<"users">) {
  const email = (await primaryEmail(ctx, user._id)) ?? undefined;
  if (email === user.email) {
    return user;
  }
  await ctx.db.patch(user._id, { email, updatedAt: Date.now() });
  return { ...user, email };
}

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
