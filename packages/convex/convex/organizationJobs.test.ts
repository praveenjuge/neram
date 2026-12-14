/// <reference types="vite/client" />
import { expect, test } from "vite-plus/test";

import { api, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { addMember, addWorkspace, signInAs, testConvex } from "../test-utils/organization";
import type { TestConvex } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

async function runningJob(t: TestConvex, kind: "member_cleanup" | "workspace_deletion") {
  const jobs = await t.run(async (ctx) => {
    const rows: Array<Doc<"organizationJobs">> = [];
    for await (const row of ctx.db.query("organizationJobs")) {
      if (row.organizationId === "org_acme" && row.status === "running") {
        rows.push(row);
      }
    }
    return rows;
  });
  return jobs.find((job) => job.kind === kind) ?? null;
}

async function setup() {
  const t = testConvex(modules);
  await addWorkspace(t, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  });
  for (const member of [
    { userId: "user_admin", role: "org:admin" as const, displayName: "Ada" },
    { userId: "user_member", role: "org:member" as const, displayName: "Bob" },
  ]) {
    await addMember(t, { organizationId: "org_acme", ...member });
  }
  const admin = await signInAs(t, {
    key: "user_admin",
    email: "ada@example.com",
    organizationId: "org_acme",
  });
  const member = await signInAs(t, {
    key: "user_member",
    email: "bob@example.com",
    organizationId: "org_acme",
  });
  return { t, admin, member };
}

async function drainDeletion(t: TestConvex) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const job = await runningJob(t, "workspace_deletion");
    if (!job) {
      return;
    }
    await t.mutation(internal.organizationJobs.purgeWorkspace, {
      jobId: job._id,
    });
  }
  throw new Error("The deletion didn't finish");
}

test("workspace deletion requires an admin and exact tenant confirmation", async () => {
  const { admin, member } = await setup();
  await expect(
    member.mutation(api.organizations.beginDeletion, {
      organizationId: "org_acme",
      slug: "acme",
      confirm: true,
    }),
  ).rejects.toThrow('"code":"FORBIDDEN"');
  await expect(
    admin.mutation(api.organizations.beginDeletion, {
      organizationId: "org_acme",
      slug: "other",
      confirm: true,
    }),
  ).rejects.toThrow('"code":"CONFIRMATION_REQUIRED"');
});

test("projected members paginate beyond 500 without truncation", async () => {
  const { t, admin } = await setup();
  const additional = Array.from({ length: 499 }, (_, index) => {
    const number = index + 3;
    return {
      organizationId: "org_acme",
      membershipId: `mem_user_${number}`,
      userId: `user_${number}`,
      role: "org:member" as const,
      displayName: `Member ${number}`,
    };
  });
  await t.run(async (ctx) => {
    const now = Date.now();
    for (const member of additional) {
      await ctx.db.insert("organizationMembers", {
        ...member,
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  const first = await admin.query(api.organizations.members, {
    paginationOpts: { cursor: null, numItems: 500 },
  });
  const second = await admin.query(api.organizations.members, {
    paginationOpts: { cursor: first.continueCursor, numItems: 500 },
  });

  expect(first.isDone).toBe(false);
  expect([...first.page, ...second.page]).toHaveLength(501);
  expect(second.page).toContainEqual(expect.objectContaining({ userId: "user_501" }));

  const projectId = await admin.mutation(api.projects.create, {
    name: "Large workspace",
  });
  const taskId = await admin.mutation(api.tasks.create, {
    projectId,
    title: "Mention anyone",
  });
  await expect(
    admin.mutation(api.taskComments.create, {
      taskId,
      body: "Thanks @Member 501",
      mentions: [
        {
          start: 7,
          length: 11,
          subject: "user_501",
          label: "Member 501",
        },
      ],
    }),
  ).resolves.toBeDefined();
});

test("member removal unassigns open work and preserves completed attribution", async () => {
  const { t, admin } = await setup();
  const projectId = await admin.mutation(api.projects.create, {
    name: "Product",
  });
  const openTask = await admin.mutation(api.tasks.create, {
    projectId,
    title: "Open",
    assigneeSubject: "user_member",
  });
  const completedTask = await admin.mutation(api.tasks.create, {
    projectId,
    title: "Completed",
    assigneeSubject: "user_member",
  });
  await admin.mutation(api.tasks.move, {
    taskId: completedTask,
    status: "done",
  });

  await admin.mutation(api.workspaces.removeMember, { userId: "user_member" });
  const job = await runningJob(t, "member_cleanup");
  expect(job).not.toBeNull();
  await t.mutation(internal.organizationJobs.cleanupMember, { jobId: job!._id });

  const memberId = await t.run(async (ctx) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_legacy_clerk_user_id", (q) => q.eq("legacyClerkUserId", "user_member"))
      .unique();
    return user?._id;
  });
  const tasks = await admin.query(api.tasks.list, { projectId });
  expect(tasks.find((task) => task._id === openTask)).not.toHaveProperty("assigneeSubject");
  expect(tasks.find((task) => task._id === completedTask)).toMatchObject({
    assigneeSubject: memberId,
    assigneeName: "Bob",
  });
});

test("workspace deletion drains task children before the workspace", async () => {
  const { t, admin } = await setup();
  const projectId = await admin.mutation(api.projects.create, {
    name: "Product",
  });
  const taskId = await admin.mutation(api.tasks.create, {
    projectId,
    title: "Delete safely",
  });
  await admin.mutation(api.subtasks.create, { taskId, title: "Child" });
  await admin.mutation(api.taskComments.create, {
    taskId,
    body: "Comment",
    mentions: [],
  });

  await admin.mutation(api.organizations.beginDeletion, {
    organizationId: "org_acme",
    slug: "acme",
    confirm: true,
  });
  await drainDeletion(t);
  await t.mutation(internal.tasks.purgeTaskData, { taskId });

  const remaining = await t.run(async (ctx) => ({
    organizations: await ctx.db.query("organizations").take(10),
    projects: await ctx.db.query("projects").take(10),
    tasks: await ctx.db.query("tasks").take(10),
    subtasks: await ctx.db.query("subtasks").take(10),
    comments: await ctx.db.query("taskComments").take(10),
    stats: await ctx.db.query("taskStats").take(10),
  }));
  expect(remaining).toEqual({
    organizations: [],
    projects: [],
    tasks: [],
    subtasks: [],
    comments: [],
    stats: [],
  });
});

test("the last member to leave starts workspace deletion", async () => {
  const { t, admin, member } = await setup();
  await member.mutation(api.workspaces.leave, {});
  expect(await runningJob(t, "member_cleanup")).not.toBeNull();
  expect(await runningJob(t, "workspace_deletion")).toBeNull();

  await admin.mutation(api.workspaces.leave, {});
  expect(await runningJob(t, "workspace_deletion")).toMatchObject({
    phase: "organizationActivity",
  });
  await drainDeletion(t);
  expect(await t.run(async (ctx) => await ctx.db.query("organizations").take(10))).toEqual([]);
});

test("a deletion that was waiting on Clerk finishes", async () => {
  const { t } = await setup();
  const jobId = await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("organizationJobs", {
      organizationId: "org_acme",
      kind: "workspace_deletion",
      status: "running",
      phase: "clerk",
      createdAt: now,
      updatedAt: now,
    });
  });
  await t.mutation(internal.organizationJobs.purgeWorkspace, { jobId });
  const state = await t.run(async (ctx) => ({
    organizations: await ctx.db.query("organizations").take(10),
    jobs: await ctx.db.query("organizationJobs").take(10),
  }));
  expect(state).toEqual({ organizations: [], jobs: [] });
});
