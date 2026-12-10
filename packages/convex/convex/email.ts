import { ConvexError, v } from "convex/values"

import { internal } from "./_generated/api"
import { env, internalAction, internalMutation } from "./_generated/server"
import type { MutationCtx } from "./_generated/server"

const MAX_ATTEMPTS = 4

export const DEFAULT_SITE_URL = "https://neram.praveenjuge.com"
const DEFAULT_FROM = "Neram <auth@neram.praveenjuge.com>"

export function siteUrl() {
  return (env.SITE_URL ?? DEFAULT_SITE_URL).replace(/\/+$/, "")
}

export function emailFrom() {
  return env.EMAIL_FROM ?? DEFAULT_FROM
}

const message = {
  from: v.string(),
  to: v.array(v.string()),
  subject: v.string(),
  text: v.optional(v.string()),
  html: v.optional(v.string()),
}

/**
 * Convex Auth sends its emails through the `lib.sendEmail` mutation of the
 * Resend component, by function handle. This mutation takes the same
 * arguments, so the auth methods can use it in its place, and queues the
 * email for Cloudflare Email Sending instead. The Resend-only options are
 * accepted and ignored.
 */
export const sendAuthEmail = internalMutation({
  args: {
    from: v.string(),
    to: v.array(v.string()),
    subject: v.optional(v.string()),
    text: v.optional(v.string()),
    html: v.optional(v.string()),
    bcc: v.optional(v.array(v.string())),
    cc: v.optional(v.array(v.string())),
    replyTo: v.optional(v.array(v.string())),
    headers: v.optional(
      v.array(v.object({ name: v.string(), value: v.string() }))
    ),
    idempotencyKey: v.optional(v.string()),
    template: v.optional(
      v.object({
        id: v.string(),
        variables: v.optional(
          v.record(v.string(), v.union(v.string(), v.number()))
        ),
      })
    ),
    options: v.object({
      apiKey: v.string(),
      initialBackoffMs: v.number(),
      retryAttempts: v.number(),
      testMode: v.boolean(),
      onEmailEvent: v.optional(v.object({ fnHandle: v.string() })),
    }),
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    const id: string = await ctx.scheduler.runAfter(0, internal.email.deliver, {
      from: args.from,
      to: args.to,
      subject: args.subject ?? "Neram",
      text: args.text,
      html: args.html,
      attempt: 1,
    })
    return id
  },
})

/** Parse `Name <address>` into the address object of the REST API. */
export function parseAddress(value: string) {
  const match = /^\s*(.*?)\s*<([^<>\s]+)>\s*$/.exec(value)
  if (!match) return { address: value.trim() }
  const name = match[1].replace(/^"|"$/g, "")
  return name ? { address: match[2], name } : { address: match[2] }
}

/**
 * Send one email with the Cloudflare Email Sending REST API. Throttling and
 * server errors are retried with backoff; anything else fails at once.
 */
export const deliver = internalAction({
  args: { ...message, attempt: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID
    const token = env.CLOUDFLARE_EMAIL_API_TOKEN
    if (!accountId || !token) {
      throw new ConvexError({
        code: "EMAIL_NOT_CONFIGURED",
        message:
          "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_EMAIL_API_TOKEN to send email.",
      })
    }
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: parseAddress(args.from),
          to: args.to,
          subject: args.subject,
          ...(args.text ? { text: args.text } : {}),
          ...(args.html ? { html: args.html } : {}),
        }),
      }
    )
    if (response.ok) return null
    const detail = (await response.text()).slice(0, 500)
    const retryable = response.status === 429 || response.status >= 500
    if (retryable && args.attempt < MAX_ATTEMPTS) {
      await ctx.scheduler.runAfter(
        1000 * 4 ** (args.attempt - 1),
        internal.email.deliver,
        { ...args, attempt: args.attempt + 1 }
      )
      return null
    }
    throw new Error(
      `Cloudflare Email Sending failed (${response.status}): ${detail}`
    )
  },
})

/** Queue an email Neram writes itself, such as a workspace invitation. */
export async function queueEmail(
  ctx: MutationCtx,
  args: { to: string; subject: string; text: string }
) {
  await ctx.scheduler.runAfter(0, internal.email.deliver, {
    from: emailFrom(),
    to: [args.to],
    subject: args.subject,
    text: args.text,
    attempt: 1,
  })
}
