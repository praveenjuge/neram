import { ConvexError, v } from "convex/values"

import { components } from "./_generated/api"
import { env, mutation, query } from "./_generated/server"
import { SESSION_TTL } from "./auth"
import { sha256 } from "./tokens"

// App Review sign-in. Apple's reviewers can't open a sign-in link sent to an
// inbox they don't have, so one demo address can sign in with a secret code
// instead. Both live in Convex env vars (REVIEW_EMAIL, REVIEW_CODE); with
// either unset, or a code shorter than MIN_CODE_LENGTH, this is off.
//
// The demo account must already exist: sign in as REVIEW_EMAIL once with an
// emailed link, and set up its workspace by hand.

const MIN_CODE_LENGTH = 20

function normalize(email: string) {
  return email.trim().normalize("NFC").toLowerCase()
}

function reviewConfig() {
  const email = env.REVIEW_EMAIL
  const code = env.REVIEW_CODE
  if (!email || !code || code.length < MIN_CODE_LENGTH) return null
  return { email: normalize(email), code }
}

/** Whether the sign-in page should ask this address for a code. */
export const isReviewEmail = query({
  args: { email: v.string() },
  returns: v.boolean(),
  handler: async (_ctx, args) => {
    const config = reviewConfig()
    return config !== null && normalize(args.email) === config.email
  },
})

/** Signs in the demo account with its code; returns the session tokens. */
export const signIn = mutation({
  args: { email: v.string(), code: v.string() },
  returns: v.object({
    accessToken: v.string(),
    refreshToken: v.string(),
    refreshTokenExpiresAt: v.number(),
    userId: v.string(),
  }),
  handler: async (ctx, args) => {
    const config = reviewConfig()
    // Compare hashes so the comparison takes the same time for any input.
    const matches =
      config !== null &&
      normalize(args.email) === config.email &&
      (await sha256(args.code.trim())) === (await sha256(config.code))
    if (!matches) {
      throw new ConvexError({
        code: "INVALID_CODE",
        message: "That code didn't work.",
      })
    }
    const found = await ctx.runMutation(
      components.authEmail.verifiedEmails.lookupEmail,
      { email: config.email }
    )
    if (!found.success) {
      throw new ConvexError({
        code: "NO_DEMO_ACCOUNT",
        message: "The demo account hasn't been set up yet.",
      })
    }
    return await ctx.runMutation(
      components.auth.public._internal_dangerous_signIn,
      {
        userId: found.userId,
        claims: { method: "reviewCode", profile: {} },
        componentPath: "review",
        ...SESSION_TTL,
      }
    )
  },
})
