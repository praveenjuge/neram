/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerEmail } from "@convex-dev/auth/components/email/test";
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { api, internal } from "./_generated/api";
import { parseAddress } from "./email";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const ISSUER = "https://test.convex.cloud/components/auth";

vi.stubEnv("CONVEX_CLOUD_URL", "https://test.convex.cloud");
vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct");
vi.stubEnv("CLOUDFLARE_EMAIL_API_TOKEN", "token");

afterEach(() => {
  vi.useRealTimers();
});

type FetchCall = { url: string; init: RequestInit };

function bodyOf(call: FetchCall) {
  const { body } = call.init;
  if (typeof body !== "string") {
    throw new Error("Expected a JSON body");
  }
  return body;
}

function stubCloudflare() {
  const calls: Array<FetchCall> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }),
  );
  return calls;
}

function setup() {
  stubCloudflare();
  const t = convexTest(schema, modules);
  registerCore(t);
  registerEmail(t);
  // The email component rate-limits by client IP.
  return t.withRequestMetadata({ ip: "203.0.113.7" });
}
type T = ReturnType<typeof setup>;

type QueuedEmail = { to: Array<string>; subject: string; text: string };

function isQueuedEmail(value: unknown): value is QueuedEmail {
  return (
    typeof value === "object" &&
    value !== null &&
    "to" in value &&
    Array.isArray(value.to) &&
    "text" in value &&
    typeof value.text === "string"
  );
}

async function queuedEmails(t: T) {
  const rows = await t.run(
    async (ctx) => await ctx.db.system.query("_scheduled_functions").collect(),
  );
  const emails: Array<QueuedEmail> = [];
  for (const row of rows) {
    const email: unknown = row.args[0];
    if (row.name.includes("email") && isQueuedEmail(email)) {
      emails.push(email);
    }
  }
  return emails;
}

async function lastLink(t: T, to: string) {
  const email = (await queuedEmails(t)).filter((row) => row.to[0] === to).at(-1);
  const link = email && /(https?:\/\/\S+)/.exec(email.text)?.[1];
  if (!link) {
    throw new Error(`No email to ${to}`);
  }
  return new URL(link);
}

function signedIn(t: T, tokens: { accessToken: string }) {
  return t.withIdentity({ ...sessionIdentity(tokens), issuer: ISSUER });
}

async function signIn(t: T, email: string) {
  const sent = await t.mutation(api.auth.sendEmailMagicLink, { email });
  if (!sent.success) {
    throw new Error(JSON.stringify(sent));
  }
  const link = await lastLink(t, email);
  const done = await t.mutation(api.auth.signInWithEmailMagicLink, {
    emailCode: link.searchParams.get("code")!,
    browserSecret: sent.browserSecret,
  });
  if (done.status !== "complete") {
    throw new Error(JSON.stringify(done));
  }
  return { tokens: done.tokens, as: signedIn(t, done.tokens) };
}

async function addImportedUser(t: T) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("organizations", {
      organizationId: "org_acme",
      slug: "acme",
      name: "Acme",
      state: "active",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId: "org_acme",
      membershipId: "mem_alice",
      userId: "user_alice",
      role: "org:admin",
      displayName: "Alice",
      email: "alice@example.com",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("clerkImports", {
      clerkUserId: "user_alice",
      email: "alice@example.com",
      name: "Alice Liddell",
      clerkCreatedAt: Date.parse("2026-06-21T17:00:16Z"),
      updatedAt: now,
    });
  });
}

test("a Convex Auth session gets a workspace and keeps it across sessions", async () => {
  const t = setup();
  const alice = await signIn(t, "alice@example.com");

  await expect(alice.as.query(api.organizations.current, {})).rejects.toThrow(/Choose a workspace/);
  const created = await alice.as.mutation(api.workspaces.create, {
    name: "Acme",
  });
  const current = await alice.as.query(api.organizations.current, {});
  expect(current.organization.organizationId).toBe(created.organizationId);
  expect(current.membership).toMatchObject({
    role: "org:admin",
    email: "alice@example.com",
  });

  const again = await signIn(t, "alice@example.com");
  expect(await again.as.query(api.users.me, {})).toMatchObject({
    userKey: (await alice.as.query(api.users.me, {}))?.userKey,
  });
  const second = await again.as.query(api.organizations.current, {});
  expect(second.organization.slug).toBe("acme");
});

test("an invitation needs the invited address", async () => {
  const t = setup();
  const alice = await signIn(t, "alice@example.com");
  await alice.as.mutation(api.workspaces.create, { name: "Acme" });
  await alice.as.mutation(api.workspaces.invite, {
    email: " Bob@Example.com ",
    role: "org:member",
  });
  const token = (await lastLink(t, "bob@example.com")).searchParams.get("token")!;

  const mallory = await signIn(t, "mallory@example.com");
  await expect(mallory.as.mutation(api.workspaces.acceptInvitation, { token })).rejects.toThrow(
    /Sign in as bob@example.com/,
  );

  const bob = await signIn(t, "bob@example.com");
  await bob.as.mutation(api.workspaces.acceptInvitation, { token });
  const members = await bob.as.query(api.organizations.members, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  const emails = members.page.map((member) => member.email ?? "");
  expect(emails.sort((a, b) => a.localeCompare(b))).toEqual([
    "alice@example.com",
    "bob@example.com",
  ]);
  await expect(bob.as.mutation(api.workspaces.acceptInvitation, { token })).rejects.toThrow(
    /no longer valid/,
  );
});

test("a magic-link sign-in links the imported user and keeps their workspace", async () => {
  vi.useFakeTimers();
  const t = setup();
  await addImportedUser(t);
  const sent = await t.mutation(api.auth.sendEmailMagicLink, {
    email: "alice@example.com",
  });
  if (!sent.success) {
    throw new Error(JSON.stringify(sent));
  }
  const link = await lastLink(t, "alice@example.com");
  const done = await t.mutation(api.auth.signInWithEmailMagicLink, {
    emailCode: link.searchParams.get("code")!,
    browserSecret: sent.browserSecret,
  });
  if (done.status !== "complete") {
    throw new Error(JSON.stringify(done));
  }
  const alice = signedIn(t, done.tokens);

  const me = await alice.query(api.users.me, {});
  expect(me).toMatchObject({
    userKey: me?.userId,
    email: "alice@example.com",
  });
  const current = await alice.query(api.organizations.current, {});
  expect(current.organization.organizationId).toBe("org_acme");
  expect(current.membership).toMatchObject({ role: "org:admin", userId: me?.userId });
  const rows = await t.run(async (ctx) => await ctx.db.query("clerkImports").collect());
  expect(rows).toHaveLength(0);
});

test("auth emails go to Cloudflare Email Sending", async () => {
  vi.useFakeTimers();
  const t = setup();
  const calls = stubCloudflare();
  await t.mutation(api.auth.sendEmailMagicLink, { email: "ada@example.com" });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const sent = calls.filter((call) => bodyOf(call).includes("ada@example.com"));
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toBe("https://api.cloudflare.com/client/v4/accounts/acct/email/sending/send");
  expect(sent[0].init.headers).toMatchObject({ Authorization: "Bearer token" });
  const body = JSON.parse(bodyOf(sent[0]));
  expect(body).toMatchObject({
    from: { address: "auth@neram.praveenjuge.com", name: "Neram" },
    to: ["ada@example.com"],
  });
  expect(body.text).toContain("https://neram.praveenjuge.com/auth/magic-link?code=");
});

test("parseAddress reads display names", () => {
  expect(parseAddress("Neram <auth@example.com>")).toEqual({
    address: "auth@example.com",
    name: "Neram",
  });
  expect(parseAddress("auth@example.com")).toEqual({
    address: "auth@example.com",
  });
});

test("Cloudflare throttling is retried with backoff", async () => {
  vi.useFakeTimers();
  const t = setup();
  const statuses = [503, 429, 200];
  const fetchMock = vi.fn(async () => new Response("{}", { status: statuses.shift() ?? 200 }));
  vi.stubGlobal("fetch", fetchMock);
  await t.action(internal.email.deliver, {
    from: "Neram <auth@example.com>",
    to: ["ada@example.com"],
    subject: "Hi",
    text: "Hello",
    attempt: 1,
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

async function deviceSignIn(t: T, as: ReturnType<typeof signedIn>, organizationId: string) {
  const started = await t.mutation(api.deviceAuth.start, {
    clientName: "neram CLI on laptop",
  });
  await as.mutation(api.deviceAuth.approve, {
    userCode: started.userCode,
    organizationId,
  });
  const result = await t.mutation(api.deviceAuth.poll, {
    deviceCode: started.deviceCode,
  });
  if (result.status !== "approved") {
    throw new Error(JSON.stringify(result));
  }
  return result;
}

test("the CLI signs in with a device code into the chosen workspace", async () => {
  const t = setup();
  const alice = await signIn(t, "alice@example.com");
  const acme = await alice.as.mutation(api.workspaces.create, { name: "Acme" });
  const side = await alice.as.mutation(api.workspaces.create, { name: "Side" });
  await alice.as.mutation(api.workspaces.setActive, {
    organizationId: acme.organizationId,
  });

  const started = await t.mutation(api.deviceAuth.start, {
    clientName: "neram CLI on laptop",
  });
  expect(started.userCode).toMatch(/^[B-DF-HJ-NP-TV-XZ]{4}-[B-DF-HJ-NP-TV-XZ]{4}$/);
  expect(started.verificationUriComplete).toBe(
    `https://neram.praveenjuge.com/device?code=${started.userCode}`,
  );

  const typed = started.userCode.replace("-", " ").toLowerCase();
  expect(await t.query(api.deviceAuth.lookup, { userCode: typed })).toBeNull();
  expect(await alice.as.query(api.deviceAuth.lookup, { userCode: typed })).toMatchObject({
    clientName: "neram CLI on laptop",
    returnToApp: false,
    status: "pending",
  });

  const poll = () => t.mutation(api.deviceAuth.poll, { deviceCode: started.deviceCode });
  expect(await poll()).toEqual({ status: "pending" });
  expect(await poll()).toEqual({ status: "slow_down" });

  const bob = await signIn(t, "bob@example.com");
  await expect(
    bob.as.mutation(api.deviceAuth.approve, {
      userCode: typed,
      organizationId: side.organizationId,
    }),
  ).rejects.toThrow(/Workspace not found/);

  await alice.as.mutation(api.deviceAuth.approve, {
    userCode: typed,
    organizationId: side.organizationId,
  });
  const approved = await poll();
  if (approved.status !== "approved") {
    throw new Error(JSON.stringify(approved));
  }
  expect(await poll()).toEqual({ status: "expired" });

  const cli = signedIn(t, approved);
  const cliWorkspace = await cli.query(api.organizations.current, {});
  expect(cliWorkspace.organization.organizationId).toBe(side.organizationId);
  const status = await cli.query(api.agent.status, {});
  expect(status.identity).toMatchObject({ email: "alice@example.com" });
  const browserWorkspace = await alice.as.query(api.organizations.current, {});
  expect(browserWorkspace.organization.organizationId).toBe(acme.organizationId);

  const refreshed = await t.mutation(api.auth.refreshSession, {
    refreshToken: approved.refreshToken,
  });
  if (refreshed.kind !== "rotated") {
    throw new Error(JSON.stringify(refreshed));
  }
  const again = signedIn(t, refreshed.tokens);
  const after = await again.query(api.organizations.current, {});
  expect(after.organization.organizationId).toBe(side.organizationId);

  await again.mutation(api.workspaces.setActive, {
    organizationId: acme.organizationId,
  });
  const switched = await again.query(api.organizations.current, {});
  expect(switched.organization.organizationId).toBe(acme.organizationId);

  await t.mutation(api.auth.signOut, {
    refreshToken: refreshed.tokens.refreshToken,
  });
  expect(await again.query(api.auth.isAuthenticated, {})).toBe(false);
});

test("a device code can be denied, and expires", async () => {
  vi.useFakeTimers();
  const t = setup();
  const alice = await signIn(t, "alice@example.com");
  const acme = await alice.as.mutation(api.workspaces.create, { name: "Acme" });

  const denied = await t.mutation(api.deviceAuth.start, {});
  await alice.as.mutation(api.deviceAuth.deny, { userCode: denied.userCode });
  expect(await t.mutation(api.deviceAuth.poll, { deviceCode: denied.deviceCode })).toEqual({
    status: "denied",
  });
  await expect(
    alice.as.mutation(api.deviceAuth.approve, {
      userCode: denied.userCode,
      organizationId: acme.organizationId,
    }),
  ).rejects.toThrow(/expired or was already used/);

  const late = await t.mutation(api.deviceAuth.start, {});
  vi.setSystemTime(Date.now() + 11 * 60 * 1000);
  expect(await alice.as.query(api.deviceAuth.lookup, { userCode: late.userCode })).toMatchObject({
    status: "expired",
  });
  await expect(
    alice.as.mutation(api.deviceAuth.approve, {
      userCode: late.userCode,
      organizationId: acme.organizationId,
    }),
  ).rejects.toThrow(/expired or was already used/);
  expect(await t.mutation(api.deviceAuth.poll, { deviceCode: late.deviceCode })).toEqual({
    status: "expired",
  });
  expect(await t.mutation(api.deviceAuth.poll, { deviceCode: "not-a-code" })).toEqual({
    status: "expired",
  });

  const tokens = await deviceSignIn(t, alice.as, acme.organizationId);
  expect(tokens.refreshToken).toBeTruthy();
});

test("the apps sign in with the same flow and return to neram://", async () => {
  const t = setup();
  const alice = await signIn(t, "alice@example.com");
  const acme = await alice.as.mutation(api.workspaces.create, { name: "Acme" });

  const started = await t.mutation(api.deviceAuth.start, {
    clientName: "Neram for iPhone",
    returnToApp: true,
  });
  expect(await alice.as.query(api.deviceAuth.lookup, { userCode: started.userCode })).toMatchObject(
    { clientName: "Neram for iPhone", returnToApp: true },
  );
  await alice.as.mutation(api.deviceAuth.approve, {
    userCode: started.userCode,
    organizationId: acme.organizationId,
  });
  const result = await t.mutation(api.deviceAuth.poll, {
    deviceCode: started.deviceCode,
  });
  if (result.status !== "approved") {
    throw new Error(JSON.stringify(result));
  }
  const app = signedIn(t, result);
  const current = await app.query(api.organizations.current, {});
  expect(current.organization.organizationId).toBe(acme.organizationId);
});

test("people are shown by email, and old names are backfilled to emails", async () => {
  vi.useFakeTimers();
  const t = setup();
  const alice = await signIn(t, "alice@example.com");
  const { organizationId } = await alice.as.mutation(api.workspaces.create, {
    name: "Acme",
  });
  const me = await alice.as.query(api.users.me, {});
  if (!me) {
    throw new Error("Not signed in");
  }
  expect(me).not.toHaveProperty("name");

  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { name: "Alice Liddell" });
    const member = await ctx.db
      .query("organizationMembers")
      .withIndex("by_organization_and_user", (q) =>
        q.eq("organizationId", organizationId).eq("userId", me.userKey),
      )
      .unique();
    await ctx.db.patch(member!._id, { displayName: "Alice Liddell" });
    await ctx.db.insert("organizationActivity", {
      organizationId,
      actorUserId: me.userKey,
      actorName: "Alice Liddell",
      type: "sprint.started",
      createdAt: Date.now(),
    });
  });

  const members = await alice.as.query(api.organizations.members, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(members.page[0].displayName).toBe("alice@example.com");

  await t.mutation(internal.migrations.namesToEmails, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const rows = await t.run(async (ctx) => ({
    user: await ctx.db.get(me.userId),
    member: await ctx.db.query("organizationMembers").first(),
    activity: await ctx.db.query("organizationActivity").first(),
  }));
  expect(rows.user?.name).toBeUndefined();
  expect(rows.member?.displayName).toBe("alice@example.com");
  expect(rows.activity?.actorName).toBe("alice@example.com");
});

async function lastCode(t: T, to: string) {
  const email = (await queuedEmails(t)).filter((row) => row.to[0] === to).at(-1);
  const code = email && /\b(\d{6})\b/.exec(email.text)?.[1];
  if (!code) {
    throw new Error(`No code email to ${to}`);
  }
  return code;
}

async function sendCode(t: T, email: string) {
  const sent = await t.mutation(api.emailCode.send, { email });
  if (!sent.success) {
    throw new Error(sent.message);
  }
  return sent.deviceSecret;
}

test("the apps sign in with a 6-digit emailed code", async () => {
  const t = setup();
  const deviceSecret = await sendCode(t, "Ada@Example.com");
  const emails = await queuedEmails(t);
  expect(emails.at(-1)?.subject).toMatch(/^\d{6} is your Neram code$/);
  expect(emails.at(-1)?.text).not.toContain("http");
  const code = await lastCode(t, "Ada@Example.com");

  const wrong = code === "000000" ? "111111" : "000000";
  expect(
    await t.mutation(api.emailCode.verify, {
      email: "ada@example.com",
      code: wrong,
      deviceSecret,
    }),
  ).toEqual({ success: false, message: "That code isn't right." });
  const other = await sendCode(t, "ada@example.com");
  const otherTry = await t.mutation(api.emailCode.verify, {
    email: "ada@example.com",
    code,
    deviceSecret: other,
  });
  expect(otherTry.success).toBe(false);

  const done = await t.mutation(api.emailCode.verify, {
    email: " ADA@example.com",
    code: code.slice(0, 3) + " " + code.slice(3),
    deviceSecret,
  });
  if (!done.success) {
    throw new Error(done.message);
  }
  const me = await signedIn(t, done.tokens).query(api.users.me, {});
  expect(me?.email).toBe("Ada@Example.com");

  const again = await t.mutation(api.emailCode.verify, {
    email: "ada@example.com",
    code,
    deviceSecret,
  });
  expect(again.success).toBe(false);

  const viaLink = await signIn(t, "Ada@Example.com");
  expect(await viaLink.as.query(api.users.me, {})).toEqual(me);
});

test("a code allows 5 tries, and an address 10 codes an hour", async () => {
  const t = setup();
  const deviceSecret = await sendCode(t, "bob@example.com");
  const code = await lastCode(t, "bob@example.com");
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) {
    await t.mutation(api.emailCode.verify, {
      email: "bob@example.com",
      code: wrong,
      deviceSecret,
    });
  }
  const late = await t.mutation(api.emailCode.verify, {
    email: "bob@example.com",
    code,
    deviceSecret,
  });
  expect(late).toEqual({
    success: false,
    message: "That code has expired. Send a new one.",
  });

  const rows = await t.run(async (ctx) => {
    for (let i = 0; i < 9; i++) {
      await ctx.db.insert("emailCodes", {
        email: "carol@example.com",
        codeHash: "x",
        attempts: 0,
        expiresAt: Date.now(),
      });
    }
    return null;
  });
  expect(rows).toBeNull();
  await sendCode(t, "carol@example.com");
  const blocked = await t.mutation(api.emailCode.send, {
    email: "carol@example.com",
  });
  expect(blocked).toEqual({
    success: false,
    message: "Too many codes. Try again in an hour.",
  });
});

test("the App Review demo account signs in with its fixed code", async () => {
  vi.stubEnv("REVIEW_EMAIL", "Review@Example.com");
  vi.stubEnv("REVIEW_CODE", "246810");
  try {
    const t = setup();
    const { as: first } = await signIn(t, "review@example.com");
    const me = await first.query(api.users.me, {});
    const before = (await queuedEmails(t)).length;

    const deviceSecret = await sendCode(t, "REVIEW@example.com");
    expect((await queuedEmails(t)).length).toBe(before);
    const wrong = await t.mutation(api.emailCode.verify, {
      email: "review@example.com",
      code: "135791",
      deviceSecret,
    });
    expect(wrong.success).toBe(false);
    const done = await t.mutation(api.emailCode.verify, {
      email: "review@example.com",
      code: "246810",
      deviceSecret,
    });
    if (!done.success) {
      throw new Error(done.message);
    }
    expect(await signedIn(t, done.tokens).query(api.users.me, {})).toEqual(me);
  } finally {
    vi.stubEnv("REVIEW_EMAIL", undefined);
    vi.stubEnv("REVIEW_CODE", undefined);
  }
});

test("a review code stored before kind and state existed still signs in once", async () => {
  vi.stubEnv("REVIEW_EMAIL", "review@example.com");
  vi.stubEnv("REVIEW_CODE", "246810");
  try {
    const t = setup();
    await signIn(t, "review@example.com");
    const deviceSecret = await sendCode(t, "review@example.com");
    await t.run(async (ctx) => {
      const row = await ctx.db.query("emailCodes").order("desc").first();
      await ctx.db.patch(row!._id, { kind: undefined, state: undefined });
    });
    const verify = () =>
      t.mutation(api.emailCode.verify, {
        email: "review@example.com",
        code: "246810",
        deviceSecret,
      });
    expect((await verify()).success).toBe(true);
    expect(await verify()).toMatchObject({ success: false });
  } finally {
    vi.stubEnv("REVIEW_EMAIL", undefined);
    vi.stubEnv("REVIEW_CODE", undefined);
  }
});

test("the review code must be 6 digits, or the address gets a normal email", async () => {
  vi.stubEnv("REVIEW_EMAIL", "review@example.com");
  vi.stubEnv("REVIEW_CODE", "short");
  try {
    const t = setup();
    await sendCode(t, "review@example.com");
    expect(await lastCode(t, "review@example.com")).toMatch(/^\d{6}$/);
  } finally {
    vi.stubEnv("REVIEW_EMAIL", undefined);
    vi.stubEnv("REVIEW_CODE", undefined);
  }
});
