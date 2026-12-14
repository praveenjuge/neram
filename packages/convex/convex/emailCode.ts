import { createFunctionHandle } from "convex/server"
import { v } from "convex/values"

import { components, internal } from "./_generated/api"
import { env, internalMutation, mutation } from "./_generated/server"
import type { MutationCtx } from "./_generated/server"
import { SESSION_TTL } from "./auth"
import { emailFrom, siteUrl } from "./email"
import { randomToken, sha256 } from "./tokens"

// Sign-in with a 6-digit emailed code, for the apps.
//
// Convex Auth only sends links, so this rides on its email challenge: the
// challenge is started as for a link, but its email goes to `deliverCode`,
// which keeps the link's code here and emails a 6-digit code instead. The
// right 6 digits, together with the secret `send` gave the device, unlock the
// link's code, and the sign-in completes exactly as a link would, so new
// addresses get an account and a verified address the same way.
//
// A code works for 10 minutes, on the device that asked for it, for at most
// MAX_ATTEMPTS guesses. An address gets at most MAX_SENDS_PER_HOUR codes.
//
// App Review: the demo address (REVIEW_EMAIL) gets no email; its code is the
// fixed 6-digit REVIEW_CODE, under the same limits. The account must exist
// already: sign in as REVIEW_EMAIL once and set up its workspace by hand.

const METHOD_NAME = "emailCode"
const PURPOSE = "neram/emailCode/signIn"
const TTL_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5
const MAX_SENDS_PER_HOUR = 10
const HOUR_MS = 60 * 60 * 1000

const claims = { method: METHOD_NAME, profile: {} }

type Tokens = {
  accessToken: string
  refreshToken: string
  refreshTokenExpiresAt: number
  userId: string
}
type SendResult =
  | { success: true; deviceSecret: string }
  | { success: false; message: string }
type VerifyResult =
  | { success: true; tokens: Tokens }
  | { success: false; message: string }

/** A session for a user, as Convex Auth's methods make one. */
async function completeSignIn(
  ctx: MutationCtx,
  userId: string
): Promise<Tokens> {
  return await ctx.runMutation(
    components.auth.public._internal_dangerous_signIn,
    {
      claims,
      componentPath: "authEmail",
      userId,
      onSignInHandle: await createFunctionHandle(internal.users.onSignIn),
      ...SESSION_TTL,
    }
  )
}

export function normalizeEmail(email: string) {
  return email.trim().normalize("NFC").toLowerCase()
}

/** A uniformly random 6-digit code. */
export function sixDigitCode() {
  const limit = Math.floor(2 ** 32 / 1_000_000) * 1_000_000
  const value = new Uint32Array(1)
  do crypto.getRandomValues(value)
  while (value[0] >= limit)
  return String(value[0] % 1_000_000).padStart(6, "0")
}

function reviewConfig() {
  const email = env.REVIEW_EMAIL
  const code = env.REVIEW_CODE?.trim()
  if (!email || !code || !/^\d{6}$/.test(code)) return null
  return { email: normalizeEmail(email), code }
}

async function sendsInLastHour(ctx: MutationCtx, email: string) {
  const recent = await ctx.db
    .query("emailCodes")
    .withIndex("by_email", (q) => q.eq("email", email))
    .order("desc")
    .take(MAX_SENDS_PER_HOUR)
  return recent.filter((row) => row._creationTime > Date.now() - HOUR_MS).length
}

async function insertCode(
  ctx: MutationCtx,
  row: { email: string; code: string; linkCode?: string }
) {
  const id = await ctx.db.insert("emailCodes", {
    email: row.email,
    codeHash: await sha256(row.code),
    linkCode: row.linkCode,
    attempts: 0,
    expiresAt: Date.now() + TTL_MS,
  })
  // Kept an hour, so the send limit can count it.
  await ctx.scheduler.runAfter(HOUR_MS, internal.emailCode.remove, { id })
  return id
}

const sendResult = v.union(
  v.object({ success: v.literal(true), deviceSecret: v.string() }),
  v.object({ success: v.literal(false), message: v.string() })
)

/** Emails a 6-digit sign-in code, and returns the secret this device keeps. */
export const send = mutation({
  args: { email: v.string() },
  returns: sendResult,
  handler: async (ctx, args): Promise<SendResult> => {
    const email = normalizeEmail(args.email)
    if ((await sendsInLastHour(ctx, email)) >= MAX_SENDS_PER_HOUR) {
      return {
        success: false as const,
        message: "Too many codes. Try again in an hour.",
      }
    }

    const review = reviewConfig()
    if (review !== null && email === review.email) {
      const deviceSecret = randomToken(32)
      const id = await insertCode(ctx, { email, code: review.code })
      await ctx.db.patch(id, { deviceSecretHash: await sha256(deviceSecret) })
      return { success: true as const, deviceSecret }
    }

    const sendEmailHandle: string = await createFunctionHandle(
      internal.emailCode.deliverCode
    )
    const started = await ctx.runMutation(
      components.authEmail.challenge.custom.start,
      {
        email: args.email,
        purpose: PURPOSE,
        expectedUserId: null,
        url: `${siteUrl()}/auth/magic-link`,
        emailSender: {
          kind: "resend" as const,
          sendEmailHandle,
          from: emailFrom(),
          apiKey: "cloudflare",
          initialBackoffMs: 30 * 1000,
          retryAttempts: 5,
        },
        ttlMs: TTL_MS,
        subject: "Your Neram code",
        intro: "Your Neram code",
      }
    )
    if (!started.success) {
      const error = started.userError
      return {
        success: false as const,
        message:
          error.error === "RATE_LIMITED"
            ? "Too many codes. Try again in a few minutes."
            : "Enter a valid email address.",
      }
    }
    // `deliverCode` stored the code in this same transaction.
    const row = await ctx.db
      .query("emailCodes")
      .withIndex("by_email", (q) => q.eq("email", email))
      .order("desc")
      .first()
    if (!row || row.deviceSecretHash !== undefined || !row.linkCode) {
      throw new Error("The sign-in code wasn't stored")
    }
    await ctx.db.patch(row._id, {
      deviceSecretHash: await sha256(started.browserSecret),
    })
    return { success: true as const, deviceSecret: started.browserSecret }
  },
})

/**
 * The email challenge's sender (it takes the Resend component's arguments).
 * Keeps the link's code and emails a 6-digit code in its place.
 */
export const deliverCode = internalMutation({
  args: {
    from: v.string(),
    to: v.array(v.string()),
    subject: v.optional(v.string()),
    text: v.optional(v.string()),
    html: v.optional(v.string()),
    options: v.any(),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const link = /(https?:\/\/\S+)/.exec(args.text ?? "")?.[1]
    const linkCode = link ? new URL(link).searchParams.get("code") : null
    const to = args.to[0]
    if (!linkCode || !to) throw new Error("The challenge email had no link")
    const code = sixDigitCode()
    await insertCode(ctx, { email: normalizeEmail(to), code, linkCode })
    const id: string = await ctx.scheduler.runAfter(0, internal.email.deliver, {
      from: args.from,
      to: [to],
      subject: `${code} is your Neram code`,
      text:
        `Your Neram code is ${code}\n\n` +
        "It works for 10 minutes. If you didn't ask for it, you can ignore this email.",
      attempt: 1,
    })
    return id
  },
})

export const remove = internalMutation({
  args: { id: v.id("emailCodes") },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.id)) await ctx.db.delete(args.id)
    return null
  },
})

const tokens = v.object({
  accessToken: v.string(),
  refreshToken: v.string(),
  refreshTokenExpiresAt: v.number(),
  userId: v.string(),
})

const verifyResult = v.union(
  v.object({ success: v.literal(true), tokens }),
  v.object({ success: v.literal(false), message: v.string() })
)

/** Signs in with the emailed code and this device's secret. */
export const verify = mutation({
  args: { email: v.string(), code: v.string(), deviceSecret: v.string() },
  returns: verifyResult,
  handler: async (ctx, args): Promise<VerifyResult> => {
    const expired = {
      success: false as const,
      message: "That code has expired. Send a new one.",
    }
    const deviceSecretHash = await sha256(args.deviceSecret)
    const row = await ctx.db
      .query("emailCodes")
      .withIndex("by_device_secret_hash", (q) =>
        q.eq("deviceSecretHash", deviceSecretHash)
      )
      .unique()
    if (
      !row ||
      row.email !== normalizeEmail(args.email) ||
      row.expiresAt <= Date.now() ||
      row.attempts >= MAX_ATTEMPTS
    ) {
      return expired
    }
    const code = args.code.replace(/\s/g, "")
    if ((await sha256(code)) !== row.codeHash) {
      const attempts = row.attempts + 1
      await ctx.db.patch(row._id, { attempts })
      return attempts >= MAX_ATTEMPTS
        ? {
            success: false as const,
            message: "Too many tries. Send a new code.",
          }
        : { success: false as const, message: "That code isn't right." }
    }
    // Used up; the row stays until `remove` for the send limit.
    await ctx.db.patch(row._id, { attempts: MAX_ATTEMPTS })

    if (row.linkCode === undefined) {
      // The App Review demo account.
      const found = await ctx.runMutation(
        components.authEmail.verifiedEmails.lookupEmail,
        { email: row.email }
      )
      if (!found.success) return expired
      const signedIn = await completeSignIn(ctx, found.userId)
      return { success: true as const, tokens: signedIn }
    }

    const claim = {
      emailCode: row.linkCode,
      browserSecret: args.deviceSecret,
      purpose: PURPOSE,
    }
    const peek = await ctx.runQuery(
      components.authEmail.challenge.custom.peek,
      {
        ...claim,
        currentUserId: null,
      }
    )
    if (!peek.success) return expired
    if (peek.emailOwnerId === null) {
      const { userId } = await ctx.runMutation(
        components.auth.public._internal_dangerous_signUpWithoutSession,
        {
          claims,
          createUserHandle: await createFunctionHandle(
            internal.users.createUser
          ),
        }
      )
      const recorded = await ctx.runMutation(
        components.authEmail.challenge.custom
          ._internal_dangerous_completeForNewUser,
        { ...claim, userId }
      )
      if (!recorded.success) {
        throw new Error(
          `Couldn't record the address: ${recorded.userError.error}`
        )
      }
      const signedIn = await completeSignIn(ctx, userId)
      return { success: true as const, tokens: signedIn }
    }
    const complete = await ctx.runMutation(
      components.authEmail.challenge.custom.complete,
      { ...claim, currentUserId: null }
    )
    if (!complete.success || complete.emailOwnerId === null) return expired
    const signedIn = await completeSignIn(ctx, complete.emailOwnerId)
    return { success: true as const, tokens: signedIn }
  },
})
