import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { startSessionForVerifiedUser } from "./auth";
import { siteUrl } from "./email";
import { randomToken, sha256 } from "./tokens";
import { findMembership } from "./model";
import { currentUser, userKeys } from "./users";

const EXPIRES_IN_SECONDS = 10 * 60;
const POLL_INTERVAL_SECONDS = 5;
const POLL_JITTER_SECONDS = 1;
const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";
const BYTE_VALUES = 256;
const UNBIASED_BYTE_LIMIT = BYTE_VALUES - (BYTE_VALUES % USER_CODE_ALPHABET.length);

function fail(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

function newUserCode() {
  const letters: Array<string> = [];
  while (letters.length < 8) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < UNBIASED_BYTE_LIMIT && letters.length < 8) {
        letters.push(USER_CODE_ALPHABET[byte % USER_CODE_ALPHABET.length]);
      }
    }
  }
  return `${letters.slice(0, 4).join("")}-${letters.slice(4).join("")}`;
}

export function normalizeUserCode(input: string) {
  const letters = input.toUpperCase().replaceAll(/[^A-Z]/g, "");
  if (letters.length !== 8) {
    return null;
  }
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** The session id an access token is for: Convex Auth puts it in `sub`. */
function sessionIdOf(accessToken: string) {
  const payload = accessToken.split(".")[1];
  if (!payload) {
    throw new Error("Malformed access token");
  }
  const json = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
  const claims: unknown = JSON.parse(json);
  if (
    typeof claims !== "object" ||
    claims === null ||
    !("sub" in claims) ||
    typeof claims.sub !== "string"
  ) {
    throw new Error("Access token has no subject");
  }
  return claims.sub;
}

async function byUserCode(ctx: Parameters<typeof currentUser>[0], input: string) {
  const userCode = normalizeUserCode(input);
  if (!userCode) {
    return null;
  }
  return await ctx.db
    .query("deviceAuthorizations")
    .withIndex("by_user_code", (q) => q.eq("userCode", userCode))
    .unique();
}

export const start = mutation({
  args: {
    clientName: v.optional(v.string()),
    returnToApp: v.optional(v.boolean()),
  },
  returns: v.object({
    deviceCode: v.string(),
    userCode: v.string(),
    verificationUri: v.string(),
    verificationUriComplete: v.string(),
    expiresIn: v.number(),
    interval: v.number(),
  }),
  handler: async (ctx, args) => {
    const clientName = (args.clientName ?? "Neram CLI").trim().slice(0, 80);
    const deviceCode = randomToken(32);
    let userCode = newUserCode();
    while (
      await ctx.db
        .query("deviceAuthorizations")
        .withIndex("by_user_code", (q) => q.eq("userCode", userCode))
        .unique()
    ) {
      userCode = newUserCode();
    }
    const now = Date.now();
    const expiresAt = now + EXPIRES_IN_SECONDS * 1000;
    const id = await ctx.db.insert("deviceAuthorizations", {
      deviceCodeHash: await sha256(deviceCode),
      userCode,
      clientName: clientName || "Neram CLI",
      ...(args.returnToApp ? { returnToApp: true } : null),
      status: "pending",
      expiresAt,
      createdAt: now,
    });
    await ctx.scheduler.runAt(expiresAt + 60_000, internal.deviceAuth.expire, {
      id,
    });
    const verificationUri = `${siteUrl()}/device`;
    return {
      deviceCode,
      userCode,
      verificationUri,
      verificationUriComplete: `${verificationUri}?code=${userCode}`,
      expiresIn: EXPIRES_IN_SECONDS,
      interval: POLL_INTERVAL_SECONDS,
    };
  },
});

export const expire = internalMutation({
  args: { id: v.id("deviceAuthorizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.id)) {
      await ctx.db.delete(args.id);
    }
    return null;
  },
});

export const lookup = query({
  args: { userCode: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      userCode: v.string(),
      clientName: v.string(),
      returnToApp: v.boolean(),
      status: v.union(
        v.literal("pending"),
        v.literal("approved"),
        v.literal("denied"),
        v.literal("expired"),
      ),
      createdAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await currentUser(ctx))) {
      return null;
    }
    const row = await byUserCode(ctx, args.userCode);
    if (!row) {
      return null;
    }
    return {
      userCode: row.userCode,
      clientName: row.clientName,
      returnToApp: row.returnToApp === true,
      status:
        row.status === "pending" && row.expiresAt <= Date.now() ? ("expired" as const) : row.status,
      createdAt: row.createdAt,
    };
  },
});

async function pendingRequest(ctx: Parameters<typeof currentUser>[0], userCode: string) {
  const row = await byUserCode(ctx, userCode);
  if (!row || row.status !== "pending" || row.expiresAt <= Date.now()) {
    fail("INVALID_CODE", "This code has expired or was already used.");
  }
  return row;
}

export const approve = mutation({
  args: { userCode: v.string(), organizationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const current = await currentUser(ctx);
    if (!current) {
      fail("UNAUTHENTICATED", "Sign in required.");
    }
    const row = await pendingRequest(ctx, args.userCode);
    const organization = await ctx.db
      .query("organizations")
      .withIndex("by_organization_id", (q) => q.eq("organizationId", args.organizationId))
      .unique();
    if (
      !organization ||
      organization.state !== "active" ||
      !(await findMembership(ctx, args.organizationId, userKeys(current.user)))
    ) {
      fail("NOT_FOUND", "Workspace not found.");
    }
    await ctx.db.patch(row._id, {
      status: "approved",
      userId: current.user._id,
      organizationId: args.organizationId,
    });
    return null;
  },
});

export const deny = mutation({
  args: { userCode: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await currentUser(ctx))) {
      fail("UNAUTHENTICATED", "Sign in required.");
    }
    const row = await pendingRequest(ctx, args.userCode);
    await ctx.db.patch(row._id, { status: "denied" });
    return null;
  },
});

export const poll = mutation({
  args: { deviceCode: v.string() },
  returns: v.union(
    v.object({ status: v.literal("pending") }),
    v.object({ status: v.literal("slow_down") }),
    v.object({ status: v.literal("expired") }),
    v.object({ status: v.literal("denied") }),
    v.object({
      status: v.literal("approved"),
      accessToken: v.string(),
      refreshToken: v.string(),
      refreshTokenExpiresAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const deviceCodeHash = await sha256(args.deviceCode);
    const row = await ctx.db
      .query("deviceAuthorizations")
      .withIndex("by_device_code_hash", (q) => q.eq("deviceCodeHash", deviceCodeHash))
      .unique();
    const now = Date.now();
    if (!row || row.expiresAt <= now) {
      if (row) {
        await ctx.db.delete(row._id);
      }
      return { status: "expired" as const };
    }
    if (row.status === "denied") {
      await ctx.db.delete(row._id);
      return { status: "denied" as const };
    }
    if (row.status === "pending") {
      const tooSoon =
        row.lastPolledAt !== undefined &&
        now - row.lastPolledAt < (POLL_INTERVAL_SECONDS - POLL_JITTER_SECONDS) * 1000;
      await ctx.db.patch(row._id, { lastPolledAt: now });
      return { status: tooSoon ? ("slow_down" as const) : ("pending" as const) };
    }
    const { userId, organizationId } = row;
    if (!userId || !organizationId) {
      throw new Error("An approved device request has no user or workspace");
    }
    await ctx.db.delete(row._id);
    const tokens = await startSessionForVerifiedUser(ctx, userId, "approvedDevice");
    await ctx.db.insert("sessionWorkspaces", {
      sessionId: sessionIdOf(tokens.accessToken),
      userId,
      organizationId,
      updatedAt: now,
    });
    return {
      status: "approved" as const,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    };
  },
});
