import { ConvexError, v } from "convex/values";

import { components, internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { SESSION_TTL } from "./auth";
import { siteUrl } from "./email";
import { randomToken, sha256 } from "./tokens";
import { currentUser, userKey } from "./users";
import { membershipOf } from "./workspaces";

// Device code sign-in (in the style of RFC 8628) for the CLI. The CLI starts
// a request and polls with its secret device code; the person opens the link,
// checks the short user code, picks a workspace and approves. The next poll
// mints a Convex Auth session that opens in that workspace.
//
// The iOS, macOS and Android apps use the same flow in a browser sheet: with
// `returnToApp`, the page opens neram://auth when the person approves or
// denies, and the app polls once. That link carries no secret, so another app
// that claims the neram:// scheme learns nothing: the device code never leaves
// the app that started the request.

const EXPIRES_IN_SECONDS = 10 * 60;
const POLL_INTERVAL_SECONDS = 5;
// Letters only, without vowels, so a code can't spell words or be misread.
const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";

function fail(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

function newUserCode() {
  const letters: Array<string> = [];
  while (letters.length < 8) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      // 240 is the largest multiple of 20 under 256: no letter is favored.
      if (byte < 240 && letters.length < 8) {
        letters.push(USER_CODE_ALPHABET[byte % USER_CODE_ALPHABET.length]);
      }
    }
  }
  return `${letters.slice(0, 4).join("")}-${letters.slice(4).join("")}`;
}

/** "bcdf ghjk", "BCDFGHJK" and "BCDF-GHJK" are the same code. */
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
    // A clash is unlikely (20^8 codes), but a code must name one request.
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

/** What the approval page shows for a code. */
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
      !(await membershipOf(ctx, args.organizationId, userKey(current.user)))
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

/**
 * The CLI asks every `interval` seconds. Approved requests are redeemed once:
 * the request is deleted as the session is minted.
 */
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
      // Allow a second of jitter before telling the CLI to back off.
      const tooSoon =
        row.lastPolledAt !== undefined &&
        now - row.lastPolledAt < (POLL_INTERVAL_SECONDS - 1) * 1000;
      await ctx.db.patch(row._id, { lastPolledAt: now });
      return { status: tooSoon ? ("slow_down" as const) : ("pending" as const) };
    }
    const { userId, organizationId } = row;
    if (!userId || !organizationId) {
      throw new Error("An approved device request has no user or workspace");
    }
    await ctx.db.delete(row._id);
    // The person approved this device while signed in, so it signs in as them,
    // like a method that verified the user its own way.
    const tokens = await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
      userId,
      claims: { method: "deviceCode", profile: {} },
      componentPath: "deviceAuth",
      ...SESSION_TTL,
    });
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
