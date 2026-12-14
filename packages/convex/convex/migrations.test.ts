/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { claimImport } from "./importedUsers";
import { addWorkspace, organizationFixture, testConvex } from "../test-utils/organization";
import type { TestConvex } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

const tables = [
  "organizations",
  "organizationMembers",
  "organizationJobs",
  "organizationActivity",
  "tasks",
  "taskComments",
  "sprintTaskEntries",
  "workspaceInvitations",
  "emailCodes",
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

async function runTwice(t: TestConvex, migrate: (args: { dryRun?: boolean }) => Promise<null>) {
  const before = await rows(t);
  await migrate({ dryRun: true });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await rows(t)).toEqual(before);
  await run(t, migrate);
  const once = await rows(t);
  await run(t, migrate);
  expect(await rows(t)).toEqual(once);
  const runs = await t.run(async (ctx) => await ctx.db.query("migrationRuns").collect());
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

async function userIdOf(t: TestConvex, key: string) {
  return await t.run(async (ctx) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_legacy_clerk_user_id", (q) => q.eq("legacyClerkUserId", key))
      .unique();
    if (!user) {
      throw new Error(`No user for ${key}`);
    }
    return user._id;
  });
}

test("retireClerkJobs finishes Clerk-phase deletions and drops externalDeletion", async () => {
  const t = testConvex(modules);
  await addWorkspace(t, { organizationId: "org_gone", slug: "gone", name: "Gone" });
  const keptJob = await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("organizationJobs", {
      organizationId: "org_gone",
      kind: "workspace_deletion",
      status: "running",
      phase: "clerk",
      externalDeletion: true,
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.insert("organizationJobs", {
      organizationId: "org_other",
      kind: "member_cleanup",
      status: "completed",
      phase: "tasks",
      externalDeletion: false,
      createdAt: now,
      updatedAt: now,
    });
  });

  await runTwice(t, (args) => t.mutation(internal.migrations.retireClerkJobs, args));

  const after = await t.run(async (ctx) => ({
    organizations: await ctx.db.query("organizations").collect(),
    jobs: await ctx.db.query("organizationJobs").collect(),
  }));
  expect(after.organizations).toEqual([]);
  expect(after.jobs).toHaveLength(1);
  expect(after.jobs[0]._id).toBe(keptJob);
  expect(after.jobs[0]).not.toHaveProperty("externalDeletion");
});

test("legacyActivityTypes maps old Sprint events to current ones", async () => {
  const t = testConvex(modules);
  await t.run(async (ctx) => {
    for (const type of [
      "sprint.rolled_over",
      "sprint.early_closed",
      "sprint.cadence_changed",
      "sprint.started",
    ] as const) {
      await ctx.db.insert("organizationActivity", {
        organizationId: "org_acme",
        actorUserId: "system",
        actorName: "Neram",
        type,
        sprintNumber: 3,
        createdAt: Date.now(),
      });
    }
  });

  await runTwice(t, (args) => t.mutation(internal.migrations.legacyActivityTypes, args));

  const types = await t.run(async (ctx) =>
    (await ctx.db.query("organizationActivity").collect()).map((row) => row.type),
  );
  expect(types).toEqual([
    "sprint.ended",
    "sprint.ended",
    "sprint.duration_changed",
    "sprint.started",
  ]);
});

test("userKeysToIds rewrites Clerk-era keys to user ids and access keeps working", async () => {
  const { t, alice, bob } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, { name: "Roadmap" });
  const aliceId = await userIdOf(t, "user_alice");
  const bobId = await userIdOf(t, "user_bob");
  await t.run(async (ctx) => {
    const now = Date.now();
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
      membershipId: "dup",
      userId: bobId,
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
      displayName: "Unclaimed",
      createdAt: now,
      updatedAt: now,
    });
  });
  expect(await bob.query(api.tasks.listAll, {})).toHaveLength(1);

  await runTwice(t, (args) => t.mutation(internal.migrations.userKeysToIds, args));

  const after = await t.run(async (ctx) => ({
    members: await ctx.db.query("organizationMembers").collect(),
    task: await ctx.db.query("tasks").first(),
    comment: await ctx.db.query("taskComments").first(),
    activity: await ctx.db.query("organizationActivity").first(),
    invitation: await ctx.db.query("workspaceInvitations").first(),
  }));
  expect(after.members.map((member) => member.userId).sort()).toEqual(
    [aliceId, bobId, "user_unclaimed"].sort(),
  );
  expect(after.task?.assigneeSubject).toBe(bobId);
  expect(after.comment).toMatchObject({
    authorSubject: aliceId,
    mentions: [{ subject: bobId }],
  });
  expect(after.activity).toMatchObject({
    actorUserId: aliceId,
    recipientUserId: bobId,
    assigneeUserId: bobId,
  });
  expect(after.invitation?.invitedBy).toBe(aliceId);

  expect((await alice.query(api.organizations.current, {})).membership.role).toBe("org:admin");
  expect(await bob.query(api.tasks.listAll, {})).toHaveLength(1);
  const inbox = await bob.query(api.activity.list, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(inbox.page).toHaveLength(1);
});

test("repairSprintPlacement matches task placement to Sprint entries", async () => {
  const t = testConvex(modules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const base = { organizationId: "org_acme", createdAt: now, updatedAt: now };
    const current = await ctx.db.insert("sprints", {
      ...base,
      number: 2,
      state: "current",
      startsAt: now,
    });
    const closed = await ctx.db.insert("sprints", {
      ...base,
      number: 1,
      state: "closed",
      startsAt: now - 1000,
      closedAt: now,
    });
    await ctx.db.insert("organizationSettings", {
      ...base,
      sprintDuration: "open",
      nextSprintNumber: 3,
      currentSprintId: current,
      rolloverStatus: "idle",
    });
    const projectId = await ctx.db.insert("projects", {
      ...base,
      name: "Roadmap",
      taskCount: 4,
      todoCount: 4,
      inProgressCount: 0,
      doneCount: 0,
    });
    const task = async (title: string, currentSprintId?: Id<"sprints">) =>
      await ctx.db.insert("tasks", {
        ...base,
        projectId,
        title,
        status: "todo",
        currentSprintId,
        position: now,
      });
    const entry = async (sprintId: Id<"sprints">, taskId: Id<"tasks">) =>
      await ctx.db.insert("sprintTaskEntries", {
        organizationId: "org_acme",
        sprintId,
        taskId,
        projectId,
        projectNameSnapshot: "Roadmap",
        taskTitleSnapshot: "Task",
        origin: "planned",
        actorUserId: "system",
        actorName: "Neram",
        addedAt: now,
      });
    const healthy = await task("Healthy", current);
    const healthyEntry = await entry(current, healthy);
    const placedOnly = await task("Placed without entry", current);
    const stranded = await task("Stranded in a closed Sprint", closed);
    const unplaced = await task("Entry without placement");
    const unplacedEntry = await entry(current, unplaced);
    const history = await task("Closed history");
    const historyEntry = await entry(closed, history);
    return {
      current,
      healthy,
      healthyEntry,
      placedOnly,
      stranded,
      unplacedEntry,
      historyEntry,
    };
  });

  await runTwice(t, (args) => t.mutation(internal.migrations.repairSprintPlacement, args));

  const after = await t.run(async (ctx) => ({
    healthy: await ctx.db.get(ids.healthy),
    healthyEntry: await ctx.db.get(ids.healthyEntry),
    placedOnly: await ctx.db.get(ids.placedOnly),
    placedOnlyEntries: await ctx.db
      .query("sprintTaskEntries")
      .withIndex("by_sprint_task_and_removed", (q) =>
        q.eq("sprintId", ids.current).eq("taskId", ids.placedOnly).eq("removedAt", undefined),
      )
      .collect(),
    stranded: await ctx.db.get(ids.stranded),
    unplacedEntry: await ctx.db.get(ids.unplacedEntry),
    historyEntry: await ctx.db.get(ids.historyEntry),
  }));
  expect(after.healthy?.currentSprintId).toBe(ids.current);
  expect(after.healthyEntry?.removedAt).toBeUndefined();
  expect(after.placedOnly?.currentSprintId).toBe(ids.current);
  expect(after.placedOnlyEntries).toHaveLength(1);
  expect(after.stranded?.currentSprintId).toBeUndefined();
  expect(after.unplacedEntry).toMatchObject({ removalReason: "repaired" });
  expect(after.historyEntry?.removedAt).toBeUndefined();
});

test("emailCodeStates backfills kind and state on old rows", async () => {
  const t = testConvex(modules);
  const ids = await t.run(async (ctx) => {
    const base = { email: "a@example.com", codeHash: "hash", expiresAt: Date.now() + 1000 };
    return {
      review: await ctx.db.insert("emailCodes", { ...base, attempts: 0 }),
      email: await ctx.db.insert("emailCodes", { ...base, linkCode: "link", attempts: 1 }),
      used: await ctx.db.insert("emailCodes", { ...base, linkCode: "link", attempts: 5 }),
    };
  });

  await runTwice(t, (args) => t.mutation(internal.migrations.emailCodeStates, args));

  const after = await t.run(async (ctx) => ({
    review: await ctx.db.get(ids.review),
    email: await ctx.db.get(ids.email),
    used: await ctx.db.get(ids.used),
  }));
  expect(after.review).toMatchObject({ kind: "review", state: "pending" });
  expect(after.email).toMatchObject({ kind: "email", state: "pending" });
  expect(after.used).toMatchObject({ kind: "email", state: "used" });
});

test("namesToEmails is idempotent", async () => {
  const { t } = await organizationFixture(modules);
  await t.run(async (ctx) => {
    const member = await ctx.db.query("organizationMembers").first();
    await ctx.db.patch(member!._id, { displayName: "Alice Liddell" });
    const user = await ctx.db.query("users").first();
    await ctx.db.patch(user!._id, { name: "Alice Liddell" });
  });

  await runTwice(t, (args) => t.mutation(internal.migrations.namesToEmails, args));

  const after = await t.run(async (ctx) => ({
    member: await ctx.db.query("organizationMembers").first(),
    user: await ctx.db.query("users").first(),
  }));
  expect(after.member?.displayName).toBe("alice@example.com");
  expect(after.user).not.toHaveProperty("name");
});

test("shipped clients can still clear an assignee with an empty string", async () => {
  const { t, alice } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, { name: "Roadmap" });
  const taskId = await alice.mutation(api.tasks.create, {
    projectId,
    title: "Assign me",
    assigneeSubject: "user_bob",
    assigneeName: "Ignored",
  });
  const bobId = await userIdOf(t, "user_bob");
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
  }));
  expect(after.member?.userId).toBe(userId);
  expect(after.activity?.actorUserId).toBe(userId);
});
