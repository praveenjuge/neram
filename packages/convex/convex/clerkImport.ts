import { v } from "convex/values"

import type { Doc } from "./_generated/dataModel"
import { internalMutation } from "./_generated/server"
import type { MutationCtx } from "./_generated/server"
import { normalizeEmail } from "./emailAddress"

// Moving users from Clerk to Convex Auth.
//
// `stage` stores Clerk's user export. A user who then signs in to Convex Auth
// with the same verified address (by magic link, or by signing up with a new
// password) is linked to their Clerk user id, which stays their key, so
// everything Neram stored for them (members, assignees, comments, activity)
// stays theirs. Passwords are not moved: users set a new one.

/** Parse CSV text (RFC 4180: quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ",") {
      row.push(field)
      field = ""
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else {
      field += char
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  const [header, ...body] = rows.filter((r) => r.some((cell) => cell !== ""))
  if (!header) return []
  return body.map((cells) =>
    Object.fromEntries(header.map((name, index) => [name, cells[index] ?? ""]))
  )
}

/**
 * Store Clerk's user export (the CSV of Settings → Export users). Run it from
 * the Convex dashboard. Users already linked are skipped, so it can run again
 * with a newer export.
 */
export const stage = internalMutation({
  args: { csv: v.string() },
  returns: v.object({
    staged: v.number(),
    alreadyLinked: v.number(),
    skipped: v.array(v.string()),
  }),
  handler: async (ctx, args) => {
    let staged = 0
    let alreadyLinked = 0
    const skipped: string[] = []
    for (const row of parseCsv(args.csv)) {
      const clerkUserId = row.id ?? ""
      const verified = (row.verified_email_addresses ?? "")
        .split(/[,;\s]+/)
        .map(normalizeEmail)
        .filter(Boolean)
      const email = normalizeEmail(row.primary_email_address ?? "")
      if (!clerkUserId.startsWith("user_") || !email) {
        skipped.push(clerkUserId || "(no id)")
        continue
      }
      // Linking trusts the address, so it must be one Clerk verified.
      if (!verified.includes(email)) {
        skipped.push(`${clerkUserId}: primary address not verified`)
        continue
      }
      const linked = await ctx.db
        .query("users")
        .withIndex("by_legacy_clerk_user_id", (q) =>
          q.eq("legacyClerkUserId", clerkUserId)
        )
        .first()
      if (linked) {
        alreadyLinked += 1
        continue
      }
      const name = [row.first_name, row.last_name]
        .map((part) => part?.trim())
        .filter(Boolean)
        .join(" ")
      const createdAt = Date.parse(row.created_at ?? "")
      const fields = {
        clerkUserId,
        email,
        ...(name ? { name } : {}),
        ...(Number.isFinite(createdAt) ? { clerkCreatedAt: createdAt } : {}),
        updatedAt: Date.now(),
      }
      const existing = await ctx.db
        .query("clerkImports")
        .withIndex("by_clerk_user_id", (q) => q.eq("clerkUserId", clerkUserId))
        .first()
      if (existing) await ctx.db.replace(existing._id, fields)
      else await ctx.db.insert("clerkImports", fields)
      staged += 1
    }
    return { staged, alreadyLinked, skipped }
  },
})

/**
 * Link a user to their staged Clerk user by a verified address, at sign-in.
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
