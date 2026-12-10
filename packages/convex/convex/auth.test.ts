/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test"
import { registerEmail } from "@convex-dev/auth/components/email/test"
import { registerPassword } from "@convex-dev/auth/components/password/test"
import { convexTest } from "convex-test"
import { afterEach, expect, test, vi } from "vitest"

import { api, internal } from "./_generated/api"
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

const EXPORT_HEADER =
  "id,first_name,last_name,username,primary_email_address,primary_phone_number," +
  "verified_email_addresses,unverified_email_addresses,verified_phone_numbers," +
  "unverified_phone_numbers,totp_secret,password_digest,password_hasher,created_at"

/** Clerk's export, with a member of an existing Clerk workspace. */
async function stageClerkExport(t: T, rows: string[]) {
  await t.mutation(internal.organizations.upsertOrganization, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  })
  await t.mutation(internal.organizations.upsertMember, {
    organizationId: "org_acme",
    membershipId: "mem_alice",
    userId: "user_alice",
    role: "org:admin",
    displayName: "Alice",
    email: "alice@example.com",
  })
  return await t.mutation(internal.clerkImport.stage, {
    csv: [EXPORT_HEADER, ...rows, ""].join("\n"),
  })
}

const ALICE_ROW =
  "user_alice,Alice,Liddell,,Alice@Example.com,,Alice@Example.com,,,,," +
  "$2a$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234,bcrypt,2026-06-21T17:00:16Z"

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

test("Clerk's export is staged once per user", async () => {
  const t = setup()
  const result = await stageClerkExport(t, [
    ALICE_ROW,
    "user_bob,,,,bob@example.com,,,bob@example.com,,,,,,2026-06-22T08:14:35Z",
    "not_a_user,,,,x@example.com,,x@example.com,,,,,,,",
  ])
  expect(result.staged).toBe(1)
  expect(result.skipped).toEqual([
    "user_bob: primary address not verified",
    "not_a_user",
  ])
  const rows = await t.run(
    async (ctx) => await ctx.db.query("clerkImports").collect()
  )
  expect(rows).toMatchObject([
    {
      clerkUserId: "user_alice",
      email: "alice@example.com",
      name: "Alice Liddell",
    },
  ])
})

test("a magic-link sign-in links the Clerk user and keeps their workspace", async () => {
  vi.useFakeTimers()
  const t = setup()
  await stageClerkExport(t, [ALICE_ROW])
  const sent = await t.mutation(api.auth.sendEmailMagicLink, {
    email: "alice@example.com",
  })
  if (!sent.success) throw new Error(JSON.stringify(sent))
  const link = await lastLink(t, "alice@example.com")
  const done = await t.mutation(api.auth.signInWithEmailMagicLink, {
    emailCode: link.searchParams.get("code")!,
    browserSecret: sent.browserSecret,
  })
  if (done.status !== "complete") throw new Error(JSON.stringify(done))
  const alice = signedIn(t, done.tokens)

  const me = await alice.query(api.users.me, {})
  expect(me).toMatchObject({ userKey: "user_alice", name: "Alice Liddell" })
  const current = await alice.query(api.organizations.current, {})
  expect(current.organization.organizationId).toBe("org_acme")
  expect(current.membership.role).toBe("org:admin")

  // Linked users are skipped when a newer export is staged.
  const again = await t.mutation(internal.clerkImport.stage, {
    csv: [EXPORT_HEADER, ALICE_ROW].join("\n"),
  })
  expect(again).toMatchObject({ staged: 0, alreadyLinked: 1 })
})

test("signing up with a new password links the Clerk user", async () => {
  const t = setup()
  await stageClerkExport(t, [ALICE_ROW])
  const alice = await signUp(t, "alice@example.com", "a brand new passphrase")
  const me = await alice.as.query(api.users.me, {})
  expect(me?.userKey).toBe("user_alice")
  const status = await alice.as.query(api.agent.status, {})
  expect(status.organization.slug).toBe("acme")
  const rows = await t.run(
    async (ctx) => await ctx.db.query("clerkImports").collect()
  )
  expect(rows).toHaveLength(0)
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

/** Start a CLI sign-in and approve it in `as`'s browser for `organizationId`. */
async function deviceSignIn(
  t: T,
  as: ReturnType<typeof signedIn>,
  organizationId: string
) {
  const started = await t.mutation(api.deviceAuth.start, {
    clientName: "neram CLI on laptop",
  })
  await as.mutation(api.deviceAuth.approve, {
    userCode: started.userCode,
    organizationId,
  })
  const result = await t.mutation(api.deviceAuth.poll, {
    deviceCode: started.deviceCode,
  })
  if (result.status !== "approved") throw new Error(JSON.stringify(result))
  return result
}

test("the CLI signs in with a device code into the chosen workspace", async () => {
  const t = setup()
  const alice = await signUp(t, "alice@example.com", "a long enough passphrase")
  const acme = await alice.as.mutation(api.workspaces.create, { name: "Acme" })
  const side = await alice.as.mutation(api.workspaces.create, { name: "Side" })
  await alice.as.mutation(api.workspaces.setActive, {
    organizationId: acme.organizationId,
  })

  const started = await t.mutation(api.deviceAuth.start, {
    clientName: "neram CLI on laptop",
  })
  expect(started.userCode).toMatch(
    /^[B-DF-HJ-NP-TV-XZ]{4}-[B-DF-HJ-NP-TV-XZ]{4}$/
  )
  expect(started.verificationUriComplete).toBe(
    `https://neram.praveenjuge.com/device?code=${started.userCode}`
  )

  // The page finds the code however it was typed, but only for signed-in people.
  const typed = started.userCode.replace("-", " ").toLowerCase()
  expect(await t.query(api.deviceAuth.lookup, { userCode: typed })).toBeNull()
  expect(
    await alice.as.query(api.deviceAuth.lookup, { userCode: typed })
  ).toMatchObject({
    clientName: "neram CLI on laptop",
    returnToApp: false,
    status: "pending",
  })

  // Waiting, then polling too fast.
  const poll = () =>
    t.mutation(api.deviceAuth.poll, { deviceCode: started.deviceCode })
  expect(await poll()).toEqual({ status: "pending" })
  expect(await poll()).toEqual({ status: "slow_down" })

  // Only a member can send the session to a workspace.
  const bob = await signUp(t, "bob@example.com", "another long passphrase")
  await expect(
    bob.as.mutation(api.deviceAuth.approve, {
      userCode: typed,
      organizationId: side.organizationId,
    })
  ).rejects.toThrow(/Workspace not found/)

  await alice.as.mutation(api.deviceAuth.approve, {
    userCode: typed,
    organizationId: side.organizationId,
  })
  const approved = await poll()
  if (approved.status !== "approved") throw new Error(JSON.stringify(approved))
  // The code works once.
  expect(await poll()).toEqual({ status: "expired" })

  const cli = signedIn(t, approved)
  const cliWorkspace = await cli.query(api.organizations.current, {})
  expect(cliWorkspace.organization.organizationId).toBe(side.organizationId)
  const status = await cli.query(api.agent.status, {})
  expect(status.identity).toMatchObject({ email: "alice@example.com" })
  // The browser session keeps its own workspace.
  const browserWorkspace = await alice.as.query(api.organizations.current, {})
  expect(browserWorkspace.organization.organizationId).toBe(acme.organizationId)

  // The CLI refreshes like any session and keeps its workspace.
  const refreshed = await t.mutation(api.auth.refreshSession, {
    refreshToken: approved.refreshToken,
  })
  if (refreshed.kind !== "rotated") throw new Error(JSON.stringify(refreshed))
  const again = signedIn(t, refreshed.tokens)
  const after = await again.query(api.organizations.current, {})
  expect(after.organization.organizationId).toBe(side.organizationId)

  // Switching from the CLI moves only its session.
  await again.mutation(api.workspaces.setActive, {
    organizationId: acme.organizationId,
  })
  const switched = await again.query(api.organizations.current, {})
  expect(switched.organization.organizationId).toBe(acme.organizationId)

  // Signing out ends the session.
  await t.mutation(api.auth.signOut, {
    refreshToken: refreshed.tokens.refreshToken,
  })
  expect(await again.query(api.auth.isAuthenticated, {})).toBe(false)
})

test("a device code can be denied, and expires", async () => {
  vi.useFakeTimers()
  const t = setup()
  const alice = await signUp(t, "alice@example.com", "a long enough passphrase")
  const acme = await alice.as.mutation(api.workspaces.create, { name: "Acme" })

  const denied = await t.mutation(api.deviceAuth.start, {})
  await alice.as.mutation(api.deviceAuth.deny, { userCode: denied.userCode })
  expect(
    await t.mutation(api.deviceAuth.poll, { deviceCode: denied.deviceCode })
  ).toEqual({ status: "denied" })
  await expect(
    alice.as.mutation(api.deviceAuth.approve, {
      userCode: denied.userCode,
      organizationId: acme.organizationId,
    })
  ).rejects.toThrow(/expired or was already used/)

  const late = await t.mutation(api.deviceAuth.start, {})
  vi.setSystemTime(Date.now() + 11 * 60 * 1000)
  expect(
    await alice.as.query(api.deviceAuth.lookup, { userCode: late.userCode })
  ).toMatchObject({ status: "expired" })
  await expect(
    alice.as.mutation(api.deviceAuth.approve, {
      userCode: late.userCode,
      organizationId: acme.organizationId,
    })
  ).rejects.toThrow(/expired or was already used/)
  expect(
    await t.mutation(api.deviceAuth.poll, { deviceCode: late.deviceCode })
  ).toEqual({ status: "expired" })
  expect(
    await t.mutation(api.deviceAuth.poll, { deviceCode: "not-a-code" })
  ).toEqual({ status: "expired" })

  // Approved sign-ins still work after the clock moved.
  const tokens = await deviceSignIn(t, alice.as, acme.organizationId)
  expect(tokens.refreshToken).toBeTruthy()
})

test("the apps sign in with the same flow and return to neram://", async () => {
  const t = setup()
  const alice = await signUp(t, "alice@example.com", "a long enough passphrase")
  const acme = await alice.as.mutation(api.workspaces.create, { name: "Acme" })

  const started = await t.mutation(api.deviceAuth.start, {
    clientName: "Neram for iPhone",
    returnToApp: true,
  })
  expect(
    await alice.as.query(api.deviceAuth.lookup, { userCode: started.userCode })
  ).toMatchObject({ clientName: "Neram for iPhone", returnToApp: true })
  await alice.as.mutation(api.deviceAuth.approve, {
    userCode: started.userCode,
    organizationId: acme.organizationId,
  })
  // The app polls once, right after the page sends it back.
  const result = await t.mutation(api.deviceAuth.poll, {
    deviceCode: started.deviceCode,
  })
  if (result.status !== "approved") throw new Error(JSON.stringify(result))
  const app = signedIn(t, result)
  const current = await app.query(api.organizations.current, {})
  expect(current.organization.organizationId).toBe(acme.organizationId)
})
