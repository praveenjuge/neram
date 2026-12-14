/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { api } from "./_generated/api";
import { claimImport } from "./importedUsers";
import { addWorkspace, organizationFixture, testConvex } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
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
