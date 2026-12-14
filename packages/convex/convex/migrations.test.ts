/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { api, internal } from "./_generated/api";
import { claimImport } from "./importedUsers";
import { addWorkspace, organizationFixture, testConvex } from "../test-utils/organization";
import type { TestConvex } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

const tables = [
  "organizationMembers",
  "organizationActivity",
  "tasks",
  "taskComments",
  "workspaceInvitations",
  "clerkImports",
  "users",
] as const;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function rows(t: TestConvex) {
  return await t.run(async (ctx) => {
    const all = [];
    for (const table of tables) {
      all.push(await ctx.db.query(table).collect());
    }
    return all;
  });
}

async function run(t: TestConvex, migrate: (args: { dryRun?: boolean }) => Promise<null>) {
  await migrate({});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function runTwice(
  t: TestConvex,
  name: string,
  migrate: (args: { dryRun?: boolean }) => Promise<null>,
) {
  const before = await rows(t);
  await migrate({ dryRun: true });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await rows(t)).toEqual(before);
  await run(t, migrate);
  const once = await rows(t);
  await run(t, migrate);
  expect(await rows(t)).toEqual(once);
  const runs = (await t.run(async (ctx) => await ctx.db.query("migrationRuns").collect())).filter(
    (row) => row.name === name,
  );
  expect(runs.map((row) => [row.dryRun, row.status])).toEqual([
    [true, "done"],
    [false, "done"],
    [false, "done"],
  ]);
  const [dry, first, second] = runs;
  expect(first.tables).toEqual(dry.tables);
  expect(first.tables.some((row) => row.changed > 0)).toBe(true);
  expect(second.tables.every((row) => row.changed === 0)).toBe(true);
}

test("dropLegacyClerkIds moves leftover Clerk keys to user ids and clears them", async () => {
  const { t, alice, bob } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, { name: "Roadmap" });
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.patch(alice.userId, { legacyClerkUserId: "user_alice" });
    await ctx.db.patch(bob.userId, { legacyClerkUserId: "user_bob" });
    const taskId = await ctx.db.insert("tasks", {
      organizationId: "org_acme",
      projectId,
      title: "Legacy",
      status: "todo",
      assigneeSubject: "user_bob",
      assigneeName: "bob@example.com",
      position: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("taskComments", {
      taskId,
      authorSubject: "user_alice",
      authorName: "alice@example.com",
      body: "Hi @Bob",
      mentions: [{ start: 3, length: 4, subject: "user_bob", label: "Bob" }],
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("organizationActivity", {
      organizationId: "org_acme",
      actorUserId: "user_alice",
      actorName: "alice@example.com",
      recipientUserId: "user_bob",
      assigneeUserId: "user_bob",
      type: "comment.mentioned",
      createdAt: now,
    });
    await ctx.db.insert("workspaceInvitations", {
      organizationId: "org_acme",
      email: "cy@example.com",
      role: "org:member",
      tokenHash: "hash",
      invitedBy: "user_alice",
      status: "pending",
      expiresAt: now + 1000,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId: "org_acme",
      membershipId: "mem_user_bob",
      userId: "user_bob",
      role: "org:member",
      displayName: "bob@example.com",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId: "org_acme",
      membershipId: "mem_unclaimed",
      userId: "user_unclaimed",
      role: "org:member",
      displayName: "dee@example.com",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("clerkImports", {
      clerkUserId: "user_alice",
      email: "alice@example.com",
      updatedAt: now,
    });
    await ctx.db.insert("clerkImports", {
      clerkUserId: "user_unclaimed",
      email: "dee@example.com",
      updatedAt: now,
    });
  });

  await runTwice(t, "dropLegacyClerkIds", (args) =>
    t.mutation(internal.migrations.dropLegacyClerkIds, args),
  );

  const after = await t.run(async (ctx) => ({
    users: await ctx.db.query("users").collect(),
    members: await ctx.db.query("organizationMembers").collect(),
    task: await ctx.db.query("tasks").first(),
    comment: await ctx.db.query("taskComments").first(),
    activity: await ctx.db.query("organizationActivity").first(),
    invitation: await ctx.db.query("workspaceInvitations").first(),
    imports: await ctx.db.query("clerkImports").collect(),
  }));
  for (const user of after.users) {
    expect(user).not.toHaveProperty("legacyClerkUserId");
  }
  expect(after.members.map((member) => member.userId).sort()).toEqual(
    [alice.userId, bob.userId, "user_unclaimed"].sort(),
  );
  expect(after.task?.assigneeSubject).toBe(bob.userId);
  expect(after.comment).toMatchObject({
    authorSubject: alice.userId,
    mentions: [{ subject: bob.userId }],
  });
  expect(after.activity).toMatchObject({
    actorUserId: alice.userId,
    recipientUserId: bob.userId,
    assigneeUserId: bob.userId,
  });
  expect(after.invitation?.invitedBy).toBe(alice.userId);
  expect(after.imports.map((row) => row.clerkUserId)).toEqual(["user_unclaimed"]);

  expect((await alice.query(api.organizations.current, {})).membership.role).toBe("org:admin");
  expect(await bob.query(api.tasks.listAll, {})).toHaveLength(1);
  const inbox = await bob.query(api.activity.list, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(inbox.page).toHaveLength(1);
});

test("shipped clients can still clear an assignee with an empty string", async () => {
  const { alice, bob } = await organizationFixture(modules);
  const bobId = bob.userId;
  const projectId = await alice.mutation(api.projects.create, { name: "Roadmap" });
  const taskId = await alice.mutation(api.tasks.create, {
    projectId,
    title: "Assign me",
    assigneeSubject: bobId,
    assigneeName: "Ignored",
  });
  expect(await alice.query(api.tasks.get, { taskId })).toMatchObject({
    assigneeSubject: bobId,
    assigneeName: "bob@example.com",
  });

  await alice.mutation(api.tasks.update, { taskId, assigneeSubject: "" });
  expect(await alice.query(api.tasks.get, { taskId })).not.toHaveProperty("assigneeSubject");

  await alice.mutation(api.tasks.update, { taskId, assigneeSubject: bobId });
  await alice.mutation(api.tasks.update, { taskId, assigneeSubject: null });
  expect(await alice.query(api.tasks.get, { taskId })).not.toHaveProperty("assigneeSubject");
});

test("claiming an imported user moves their memberships and data to the user id", async () => {
  const t = testConvex(modules);
  await addWorkspace(t, { organizationId: "org_acme", slug: "acme", name: "Acme" });
  const userId = await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("organizationMembers", {
      organizationId: "org_acme",
      membershipId: "mem_cy",
      userId: "user_cy",
      role: "org:member",
      displayName: "cy@example.com",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("organizationActivity", {
      organizationId: "org_acme",
      actorUserId: "user_cy",
      actorName: "cy@example.com",
      type: "member.joined",
      createdAt: now,
    });
    await ctx.db.insert("clerkImports", {
      clerkUserId: "user_cy",
      email: "cy@example.com",
      updatedAt: now,
    });
    return await ctx.db.insert("users", { createdAt: now, updatedAt: now });
  });

  await t.run(async (ctx) => {
    const user = await ctx.db.get(userId);
    await claimImport(ctx, user!, ["cy@example.com"]);
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const after = await t.run(async (ctx) => ({
    member: await ctx.db.query("organizationMembers").first(),
    activity: await ctx.db.query("organizationActivity").first(),
    imports: await ctx.db.query("clerkImports").collect(),
  }));
  expect(after.member?.userId).toBe(userId);
  expect(after.activity?.actorUserId).toBe(userId);
  expect(after.imports).toEqual([]);
});
