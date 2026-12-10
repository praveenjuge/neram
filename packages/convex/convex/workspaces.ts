import { ConvexError, v } from "convex/values"

import { components } from "./_generated/api"
import type { Doc } from "./_generated/dataModel"
import { mutation, query } from "./_generated/server"
import type { MutationCtx, QueryCtx } from "./_generated/server"
import { queueEmail, siteUrl } from "./email"
import { caller, requireOrganization, requireOrganizationAdmin } from "./model"
import type { Caller } from "./model"
import { removeMember as removeMembership } from "./organizations"
import { organizationRole } from "./schema"
import { displayName, syncEmail, userKey } from "./users"

// Workspaces for Convex Auth users. Clerk sessions keep managing their
// Organizations through Clerk until every client has moved over.

const MEMBERSHIP_LIMIT = 100
const PENDING_INVITATION_LIMIT = 100
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

function fail(code: string, message: string): never {
  throw new ConvexError({ code, message })
}

type ConvexAuthCaller = Caller & {
  convexAuth: NonNullable<Caller["convexAuth"]>
}

async function convexAuthCaller(
  ctx: QueryCtx | MutationCtx
): Promise<ConvexAuthCaller> {
  const who = await caller(ctx)
  if (!who.convexAuth) {
    fail("CONVEX_AUTH_REQUIRED", "Sign in again to manage workspaces here.")
  }
  return who as ConvexAuthCaller
}

/** The email component's normalization: lowercase, NFC. */
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase().normalize("NFC")
}

function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function slugify(name: string) {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "")
  return slug || "workspace"
}

function randomToken(bytes: number) {
  const data = crypto.getRandomValues(new Uint8Array(bytes))
  let binary = ""
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

async function uniqueSlug(ctx: MutationCtx, name: string) {
  const base = slugify(name)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const suffix = Array.from(
      crypto.getRandomValues(new Uint8Array(2)),
      (byte) => byte.toString(16).padStart(2, "0")
    ).join("")
    const slug = attempt === 0 ? base : `${base}-${suffix}`
    const taken = await ctx.db
      .query("organizations")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first()
    if (!taken) return slug
  }
  fail("SLUG_UNAVAILABLE", "Try another workspace name.")
}

async function membershipOf(
  ctx: QueryCtx,
  organizationId: string,
  userId: string
) {
  return await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization_and_user", (q) =>
      q.eq("organizationId", organizationId).eq("userId", userId)
    )
    .unique()
}

/** Make the workspace the session's active one, and the user's default. */
async function activate(
  ctx: MutationCtx,
  who: ConvexAuthCaller,
  organizationId: string
) {
  const { user, sessionId } = who.convexAuth
  const now = Date.now()
  const existing = await ctx.db
    .query("sessionWorkspaces")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .unique()
  if (existing) {
    await ctx.db.patch(existing._id, { organizationId, updatedAt: now })
  } else {
    await ctx.db.insert("sessionWorkspaces", {
      sessionId,
      userId: user._id,
      organizationId,
      updatedAt: now,
    })
  }
  await ctx.db.patch(user._id, {
    lastOrganizationId: organizationId,
    updatedAt: now,
  })
}

async function addMember(
  ctx: MutationCtx,
  organizationId: string,
  user: Doc<"users">,
  role: Doc<"organizationMembers">["role"]
) {
  const key = userKey(user)
  if (await membershipOf(ctx, organizationId, key)) return
  const now = Date.now()
  await ctx.db.insert("organizationMembers", {
    organizationId,
    membershipId: `${organizationId}:${key}`,
    userId: key,
    role,
    displayName: displayName(user),
    ...(user.email ? { email: user.email } : {}),
    ...(user.imageUrl ? { imageUrl: user.imageUrl } : {}),
    createdAt: now,
    updatedAt: now,
  })
}

const workspaceSummary = v.object({
  organizationId: v.string(),
  slug: v.string(),
  name: v.string(),
  role: organizationRole,
  active: v.boolean(),
})

/** The workspaces the caller belongs to, with the active one marked. */
export const listMine = query({
  args: {},
  returns: v.array(workspaceSummary),
  handler: async (ctx) => {
    const who = await caller(ctx)
    const memberships = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", who.userId))
      .take(MEMBERSHIP_LIMIT)
    const workspaces = []
    for (const membership of memberships) {
      const organization = await ctx.db
        .query("organizations")
        .withIndex("by_organization_id", (q) =>
          q.eq("organizationId", membership.organizationId)
        )
        .unique()
      if (!organization || organization.state !== "active") continue
      workspaces.push({
        organizationId: organization.organizationId,
        slug: organization.slug,
        name: organization.name,
        role: membership.role,
        active: organization.organizationId === who.organizationId,
      })
    }
    return workspaces.sort((a, b) => a.name.localeCompare(b.name))
  },
})

export const setActive = mutation({
  args: { organizationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const who = await convexAuthCaller(ctx)
    const organization = await ctx.db
      .query("organizations")
      .withIndex("by_organization_id", (q) =>
        q.eq("organizationId", args.organizationId)
      )
      .unique()
    if (
      !organization ||
      organization.state !== "active" ||
      !(await membershipOf(ctx, args.organizationId, who.userId))
    ) {
      fail("NOT_FOUND", "Workspace not found.")
    }
    await activate(ctx, who, args.organizationId)
    return null
  },
})

export const create = mutation({
  args: { name: v.string() },
  returns: v.object({ organizationId: v.string(), slug: v.string() }),
  handler: async (ctx, args) => {
    const who = await convexAuthCaller(ctx)
    const name = args.name.trim()
    if (name.length < 1 || name.length > 80) {
      fail("INVALID_NAME", "Use 1 to 80 characters.")
    }
    const owned = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", who.userId))
      .take(MEMBERSHIP_LIMIT)
    if (owned.length >= MEMBERSHIP_LIMIT) {
      fail("LIMIT_REACHED", "You belong to too many workspaces.")
    }
    const user = await syncEmail(ctx, who.convexAuth.user)
    const slug = await uniqueSlug(ctx, name)
    const now = Date.now()
    // The document id is unique and never starts with `org_`, so it can't
    // collide with an organization imported from Clerk.
    const id = await ctx.db.insert("organizations", {
      organizationId: "",
      slug,
      name,
      state: "active",
      createdAt: now,
      updatedAt: now,
    })
    const organizationId: string = id
    await ctx.db.patch(id, { organizationId })
    await addMember(ctx, organizationId, user, "org:admin")
    await activate(ctx, who, organizationId)
    return { organizationId, slug }
  },
})

export const rename = mutation({
  args: { name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await requireOrganizationAdmin(ctx)
    const name = args.name.trim()
    if (name.length < 1 || name.length > 80) {
      fail("INVALID_NAME", "Use 1 to 80 characters.")
    }
    await ctx.db.patch(access.organization._id, { name, updatedAt: Date.now() })
    return null
  },
})

const invitationRow = v.object({
  _id: v.id("workspaceInvitations"),
  email: v.string(),
  role: organizationRole,
  expiresAt: v.number(),
  createdAt: v.number(),
})

export const invitations = query({
  args: {},
  returns: v.array(invitationRow),
  handler: async (ctx) => {
    const access = await requireOrganizationAdmin(ctx)
    const rows = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_organization_and_status", (q) =>
        q
          .eq("organizationId", access.organization.organizationId)
          .eq("status", "pending")
      )
      .take(PENDING_INVITATION_LIMIT)
    return rows.map((row) => ({
      _id: row._id,
      email: row.email,
      role: row.role,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
    }))
  },
})

export const invite = mutation({
  args: { email: v.string(), role: organizationRole },
  returns: v.id("workspaceInvitations"),
  handler: async (ctx, args) => {
    const access = await requireOrganizationAdmin(ctx)
    const organizationId = access.organization.organizationId
    const email = normalizeEmail(args.email)
    if (!validEmail(email)) fail("INVALID_EMAIL", "Enter a valid email.")

    const members = await ctx.db
      .query("organizationMembers")
      .withIndex("by_organization", (q) =>
        q.eq("organizationId", organizationId)
      )
      .take(500)
    if (members.some((member) => member.email?.toLowerCase() === email)) {
      fail("ALREADY_MEMBER", "They're already in this workspace.")
    }
    const pending = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_organization_and_status", (q) =>
        q.eq("organizationId", organizationId).eq("status", "pending")
      )
      .take(PENDING_INVITATION_LIMIT)
    if (pending.length >= PENDING_INVITATION_LIMIT) {
      fail("LIMIT_REACHED", "Revoke some pending invitations first.")
    }

    const now = Date.now()
    // A new invitation replaces any earlier one to the same address.
    const earlier = await ctx.db
      .query("workspaceInvitations")
      .withIndex("by_organization_and_email", (q) =>
        q.eq("organizationId", organizationId).eq("email", email)
      )
      .take(20)
    for (const row of earlier) {
      if (row.status === "pending") {
        await ctx.db.patch(row._id, { status: "revoked", updatedAt: now })
      }
    }

    const token = randomToken(32)
    const invitationId = await ctx.db.insert("workspaceInvitations", {
      organizationId,
      email,
      role: args.role,
      tokenHash: await sha256(token),
      invitedBy: access.actor.userId,
      status: "pending",
      expiresAt: now + INVITATION_TTL_MS,
      createdAt: now,
      updatedAt: now,
    })
    const link = `${siteUrl()}/invite?token=${encodeURIComponent(token)}`
    await queueEmail(ctx, {
      to: email,
      subject: `Join ${access.organization.name} on Neram`,
      text:
        `${access.actor.name} invited you to the ${access.organization.name} ` +
        `workspace on Neram.\n\nAccept the invitation:\n${link}\n\n` +
        `The link works for 7 days. If you weren't expecting it, ignore this email.`,
    })
    return invitationId
  },
})

export const revokeInvitation = mutation({
  args: { invitationId: v.id("workspaceInvitations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await requireOrganizationAdmin(ctx)
    const row = await ctx.db.get(args.invitationId)
    if (
      !row ||
      row.organizationId !== access.organization.organizationId ||
      row.status !== "pending"
    ) {
      fail("NOT_FOUND", "Invitation not found.")
    }
    await ctx.db.patch(row._id, { status: "revoked", updatedAt: Date.now() })
    return null
  },
})

async function invitationByToken(ctx: QueryCtx, token: string) {
  if (token.length < 20 || token.length > 100) return null
  const tokenHash = await sha256(token)
  return await ctx.db
    .query("workspaceInvitations")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .unique()
}

async function organizationById(ctx: QueryCtx, organizationId: string) {
  return await ctx.db
    .query("organizations")
    .withIndex("by_organization_id", (q) =>
      q.eq("organizationId", organizationId)
    )
    .unique()
}

/** What the invitation page shows before the invitee accepts. */
export const invitation = query({
  args: { token: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      workspaceName: v.string(),
      email: v.string(),
      role: organizationRole,
      status: v.union(
        v.literal("pending"),
        v.literal("accepted"),
        v.literal("revoked"),
        v.literal("expired")
      ),
    })
  ),
  handler: async (ctx, args) => {
    const row = await invitationByToken(ctx, args.token)
    if (!row) return null
    const organization = await organizationById(ctx, row.organizationId)
    if (!organization || organization.state !== "active") return null
    return {
      workspaceName: organization.name,
      email: row.email,
      role: row.role,
      status:
        row.status === "pending" && row.expiresAt <= Date.now()
          ? ("expired" as const)
          : row.status,
    }
  },
})

export const acceptInvitation = mutation({
  args: { token: v.string() },
  returns: v.object({ organizationId: v.string(), slug: v.string() }),
  handler: async (ctx, args) => {
    const who = await convexAuthCaller(ctx)
    const row = await invitationByToken(ctx, args.token)
    if (!row || row.status !== "pending" || row.expiresAt <= Date.now()) {
      fail("INVALID_INVITATION", "This invitation is no longer valid.")
    }
    const organization = await organizationById(ctx, row.organizationId)
    if (!organization || organization.state !== "active") {
      fail("INVALID_INVITATION", "This invitation is no longer valid.")
    }
    // The invitation is for an address, so only its verified owner can use it.
    const emails = await ctx.runQuery(
      components.authEmail.verifiedEmails.getEmails,
      { userId: who.convexAuth.user._id }
    )
    if (!emails.some((entry) => normalizeEmail(entry.email) === row.email)) {
      fail(
        "EMAIL_MISMATCH",
        `Sign in as ${row.email} to accept this invitation.`
      )
    }
    const user = await syncEmail(ctx, who.convexAuth.user)
    await addMember(ctx, row.organizationId, user, row.role)
    await ctx.db.patch(row._id, { status: "accepted", updatedAt: Date.now() })
    await activate(ctx, who, row.organizationId)
    return {
      organizationId: organization.organizationId,
      slug: organization.slug,
    }
  },
})

async function adminCount(ctx: QueryCtx, organizationId: string) {
  const members = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization", (q) => q.eq("organizationId", organizationId))
    .take(500)
  return members.filter((member) => member.role === "org:admin").length
}

export const updateRole = mutation({
  args: { userId: v.string(), role: organizationRole },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await requireOrganizationAdmin(ctx)
    const organizationId = access.organization.organizationId
    const membership = await membershipOf(ctx, organizationId, args.userId)
    if (!membership) fail("NOT_FOUND", "Member not found.")
    if (membership.role === args.role) return null
    if (
      membership.role === "org:admin" &&
      (await adminCount(ctx, organizationId)) <= 1
    ) {
      fail("LAST_ADMIN", "A workspace needs at least one admin.")
    }
    await ctx.db.patch(membership._id, {
      role: args.role,
      updatedAt: Date.now(),
    })
    return null
  },
})

export const removeMember = mutation({
  args: { userId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await requireOrganizationAdmin(ctx)
    if (args.userId === access.actor.userId) {
      fail("USE_LEAVE", "Leave the workspace instead.")
    }
    const organizationId = access.organization.organizationId
    if (!(await membershipOf(ctx, organizationId, args.userId))) {
      fail("NOT_FOUND", "Member not found.")
    }
    await removeMembership(ctx, organizationId, args.userId)
    return null
  },
})

export const leave = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const access = await requireOrganization(ctx)
    const organizationId = access.organization.organizationId
    if (access.membership.role === "org:admin") {
      const members = await ctx.db
        .query("organizationMembers")
        .withIndex("by_organization", (q) =>
          q.eq("organizationId", organizationId)
        )
        .take(2)
      if (members.length > 1 && (await adminCount(ctx, organizationId)) <= 1) {
        fail("LAST_ADMIN", "Make someone else an admin before you leave.")
      }
    }
    // The last member to leave deletes the workspace.
    await removeMembership(ctx, organizationId, access.actor.userId)
    const who = await caller(ctx)
    if (who.convexAuth) {
      const { user, sessionId } = who.convexAuth
      const chosen = await ctx.db
        .query("sessionWorkspaces")
        .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
        .unique()
      if (chosen) await ctx.db.delete(chosen._id)
      if (user.lastOrganizationId === organizationId) {
        await ctx.db.patch(user._id, {
          lastOrganizationId: undefined,
          updatedAt: Date.now(),
        })
      }
    }
    return null
  },
})
