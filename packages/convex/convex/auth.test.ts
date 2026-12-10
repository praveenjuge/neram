/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test"
import { registerEmail } from "@convex-dev/auth/components/email/test"
import { registerPassword } from "@convex-dev/auth/components/password/test"
import bcrypt from "bcryptjs"
import { convexTest } from "convex-test"
import { afterEach, expect, test, vi } from "vitest"

import { api, internal } from "./_generated/api"
import type { Id } from "./_generated/dataModel"
import { parseAddress } from "./email"
import schema from "./schema"

const modules = import.meta.glob("./**/*.ts")
const ISSUER = "https://test.convex.cloud/components/auth"

// Emails a test queues can be delivered after it ends, so the environment
// stays stubbed for the whole file.
vi.stubEnv("CONVEX_CLOUD_URL", "https://test.convex.cloud")
vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct")
vi.stubEnv("CLOUDFLARE_EMAIL_API_TOKEN", "token")

afterEach(() => {
  vi.useRealTimers()
})

type FetchCall = { url: string; init: RequestInit }

/** Stub Cloudflare Email Sending, and return the requests it gets. */
function stubCloudflare() {
  const calls: FetchCall[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({ success: true }), { status: 200 })
    })
  )
  return calls
}

function setup() {
  stubCloudflare()
  const t = convexTest(schema, modules)
  registerCore(t)
  registerEmail(t)
  registerPassword(t)
  // The email component rate-limits by client IP.
  return t.withRequestMetadata({ ip: "203.0.113.7" })
}
type T = ReturnType<typeof setup>

/** The emails queued for delivery, oldest first. */
async function queuedEmails(t: T) {
  const rows = await t.run(
    async (ctx) => await ctx.db.system.query("_scheduled_functions").collect()
  )
  return rows
    .filter((row) => row.name.includes("email"))
    .map(
      (row) => row.args[0] as { to: string[]; subject: string; text: string }
    )
}

async function lastLink(t: T, to: string) {
  const email = (await queuedEmails(t)).filter((row) => row.to[0] === to).at(-1)
  const link = email && /(https?:\/\/\S+)/.exec(email.text)?.[1]
  if (!link) throw new Error(`No email to ${to}`)
  return new URL(link)
}

function signedIn(t: T, tokens: { accessToken: string }) {
  return t.withIdentity({ ...sessionIdentity(tokens), issuer: ISSUER })
}

async function signUp(t: T, email: string, password: string) {
  const started = await t.mutation(api.auth.signUpWithEmailPassword, {
    email,
    password,
  })
  if (!started.success) throw new Error(JSON.stringify(started))
  const link = await lastLink(t, email)
  const done = await t.mutation(api.auth.completeSignUpWithEmailPassword, {
    emailCode: link.searchParams.get("code")!,
    browserSecret: started.browserSecret,
  })
  if (done.status !== "complete") throw new Error(JSON.stringify(done))
  return { tokens: done.tokens, as: signedIn(t, done.tokens) }
}

/** A user as the Clerk import will create them: no password in the component. */
async function importClerkUser(t: T, email: string, password: string) {
  const userId = await t.run(async (ctx) => {
    const now = Date.now()
    return await ctx.db.insert("users", {
      legacyClerkUserId: "user_clerk_alice",
      email,
      createdAt: now,
      updatedAt: now,
    })
  })
  await (
    t as unknown as {
      runInComponent(
        name: string,
        handler: (ctx: {
          db: { insert(table: string, doc: object): Promise<unknown> }
        }) => Promise<unknown>
      ): Promise<unknown>
    }
  ).runInComponent("authEmail", async (ctx) => {
    await ctx.db.insert("verifiedEmails", {
      email,
      normalizedEmail: email.toLowerCase(),
      userId,
      isPrimary: true,
    })
  })
  await t.run(async (ctx) => {
    await ctx.db.insert("legacyPasswords", {
      userId,
      email: email.toLowerCase(),
      passwordHash: bcrypt.hashSync(password, 4),
      failedAttempts: 0,
      updatedAt: Date.now(),
    })
  })
  return userId
}

async function legacyRows(t: T, userId: Id<"users">) {
  return await t.run(
    async (ctx) =>
      await ctx.db
        .query("legacyPasswords")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
  )
}

test("a Convex Auth session gets a workspace and keeps it across sessions", async () => {
  const t = setup()
  const alice = await signUp(t, "alice@example.com", "a long enough passphrase")

  await expect(alice.as.query(api.organizations.current, {})).rejects.toThrow(
    /Choose a workspace/
  )
  const created = await alice.as.mutation(api.workspaces.create, {
    name: "Acme",
  })
  const current = await alice.as.query(api.organizations.current, {})
  expect(current.organization.organizationId).toBe(created.organizationId)
  expect(current.membership).toMatchObject({
    role: "org:admin",
    email: "alice@example.com",
  })

  // A new session opens the workspace the user chose last.
  const again = await t.mutation(api.auth.signInWithEmailPassword, {
    email: "alice@example.com",
    password: "a long enough passphrase",
  })
  if (again.status !== "complete") throw new Error(JSON.stringify(again))
  const second = await signedIn(t, again.tokens).query(
    api.organizations.current,
    {}
  )
  expect(second.organization.slug).toBe("acme")
})

test("Clerk tokens keep their Organization claim", async () => {
  const t = setup()
  await t.mutation(internal.organizations.upsertOrganization, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  })
  await t.mutation(internal.organizations.upsertMember, {
    organizationId: "org_acme",
    membershipId: "mem_1",
    userId: "user_1",
    role: "org:member",
    displayName: "Ada",
  })
  const clerk = t.withIdentity({
    subject: "user_1",
    issuer: "https://clerk.example.com",
    org_id: "org_acme",
  })
  const current = await clerk.query(api.organizations.current, {})
  expect(current.membership.userId).toBe("user_1")
  // Workspace management here is for Convex Auth sessions only.
  await expect(
    clerk.mutation(api.workspaces.create, { name: "Other" })
  ).rejects.toThrow(/Sign in again/)
})

test("an invitation needs the invited address", async () => {
  const t = setup()
  const alice = await signUp(t, "alice@example.com", "a long enough passphrase")
  await alice.as.mutation(api.workspaces.create, { name: "Acme" })
  await alice.as.mutation(api.workspaces.invite, {
    email: " Bob@Example.com ",
    role: "org:member",
  })
  const token = (await lastLink(t, "bob@example.com")).searchParams.get(
    "token"
  )!

  const mallory = await signUp(
    t,
    "mallory@example.com",
    "a long enough passphrase"
  )
  await expect(
    mallory.as.mutation(api.workspaces.acceptInvitation, { token })
  ).rejects.toThrow(/Sign in as bob@example.com/)

  const bob = await signUp(t, "bob@example.com", "a long enough passphrase")
  await bob.as.mutation(api.workspaces.acceptInvitation, { token })
  const members = await bob.as.query(api.organizations.members, {
    paginationOpts: { numItems: 10, cursor: null },
  })
  expect(members.page.map((member) => member.email).sort()).toEqual([
    "alice@example.com",
    "bob@example.com",
  ])
  await expect(
    bob.as.mutation(api.workspaces.acceptInvitation, { token })
  ).rejects.toThrow(/no longer valid/)
})

test("an imported Clerk password moves to the password component once", async () => {
  const t = setup()
  const userId = await importClerkUser(
    t,
    "alice@example.com",
    "old clerk password"
  )

  // Without the upgrade the component has no password for the user.
  await expect(
    t.mutation(api.auth.signInWithEmailPassword, {
      email: "alice@example.com",
      password: "old clerk password",
    })
  ).rejects.toThrow(/No password stored/)

  await t.mutation(api.legacyPasswords.upgrade, {
    email: "ALICE@example.com",
    password: "old clerk password",
  })
  expect(await legacyRows(t, userId)).toHaveLength(0)
  const after = await t.mutation(api.auth.signInWithEmailPassword, {
    email: "alice@example.com",
    password: "old clerk password",
  })
  if (after.status !== "complete") throw new Error(JSON.stringify(after))
  expect(after.tokens.userId).toBe(userId)
  // The user keeps their Clerk id as their key.
  const me = await signedIn(t, after.tokens).query(api.users.me, {})
  expect(me?.userKey).toBe("user_clerk_alice")
})

test("wrong Clerk passwords lock the imported hash", async () => {
  const t = setup()
  const userId = await importClerkUser(
    t,
    "alice@example.com",
    "old clerk password"
  )
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await t.mutation(api.legacyPasswords.upgrade, {
      email: "alice@example.com",
      password: "not the password",
    })
  }
  // Locked: even the right password is ignored for now.
  await t.mutation(api.legacyPasswords.upgrade, {
    email: "alice@example.com",
    password: "old clerk password",
  })
  const [row] = await legacyRows(t, userId)
  expect(row.lockedUntil).toBeGreaterThan(Date.now())
})

test("a password reset retires the imported hash", async () => {
  const t = setup()
  const userId = await importClerkUser(
    t,
    "alice@example.com",
    "old clerk password"
  )
  const started = await t.mutation(api.auth.startPasswordRecovery, {
    email: "alice@example.com",
  })
  if (!started.success) throw new Error(JSON.stringify(started))
  const link = await lastLink(t, "alice@example.com")
  const done = await t.mutation(api.auth.completePasswordRecovery, {
    emailCode: link.searchParams.get("code")!,
    browserSecret: started.browserSecret,
    newPassword: "a brand new passphrase",
  })
  expect(done.status).toBe("complete")
  expect(await legacyRows(t, userId)).toHaveLength(0)
})

test("auth emails go to Cloudflare Email Sending", async () => {
  vi.useFakeTimers()
  const t = setup()
  const calls = stubCloudflare()
  await t.mutation(api.auth.sendEmailMagicLink, { email: "ada@example.com" })
  await t.finishAllScheduledFunctions(vi.runAllTimers)

  const sent = calls.filter((call) =>
    (call.init.body as string).includes("ada@example.com")
  )
  expect(sent).toHaveLength(1)
  expect(sent[0].url).toBe(
    "https://api.cloudflare.com/client/v4/accounts/acct/email/sending/send"
  )
  expect(sent[0].init.headers).toMatchObject({ Authorization: "Bearer token" })
  const body = JSON.parse(sent[0].init.body as string)
  expect(body).toMatchObject({
    from: { address: "auth@neram.praveenjuge.com", name: "Neram" },
    to: ["ada@example.com"],
  })
  expect(body.text).toContain(
    "https://neram.praveenjuge.com/auth/magic-link?code="
  )
})

test("parseAddress reads display names", () => {
  expect(parseAddress("Neram <auth@example.com>")).toEqual({
    address: "auth@example.com",
    name: "Neram",
  })
  expect(parseAddress("auth@example.com")).toEqual({
    address: "auth@example.com",
  })
})

test("Cloudflare throttling is retried with backoff", async () => {
  vi.useFakeTimers()
  const t = setup()
  const statuses = [503, 429, 200]
  const fetchMock = vi.fn(
    async () => new Response("{}", { status: statuses.shift() ?? 200 })
  )
  vi.stubGlobal("fetch", fetchMock)
  await t.action(internal.email.deliver, {
    from: "Neram <auth@example.com>",
    to: ["ada@example.com"],
    subject: "Hi",
    text: "Hello",
    attempt: 1,
  })
  await t.finishAllScheduledFunctions(vi.runAllTimers)
  expect(fetchMock).toHaveBeenCalledTimes(3)
})
