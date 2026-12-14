/// <reference types="vite/client" />
import { registerEmail } from "@convex-dev/auth/components/email/test";
import { expect, test, vi } from "vite-plus/test";

import { api } from "./_generated/api";
import { DELETED_NAME } from "./account";
import { addMember, addWorkspace, organizationFixture } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const fixture = await organizationFixture(modules);
  registerEmail(fixture.t);
  return fixture;
}

test("deleting an account hands over admin and renames the person in history", async () => {
  vi.useFakeTimers();
  const { t, alice, bob } = await setup();
  const projectId = await alice.mutation(api.projects.create, {
    name: "Roadmap",
  });
  const taskId = await alice.mutation(api.tasks.create, {
    projectId,
    title: "Ship",
    assigneeSubject: alice.userId,
  });
  await alice.mutation(api.tasks.move, { taskId, status: "done" });
  const aliceComment = await alice.mutation(api.taskComments.create, {
    taskId,
    body: "Done, thanks",
    mentions: [],
  });
  const label = "alice@example.com";
  const body = `Nice @${label} and @bob@example.com!`;
  const bobComment = await bob.mutation(api.taskComments.create, {
    taskId,
    body,
    mentions: [
      { start: 5, length: label.length + 1, subject: alice.userId, label },
      {
        start: body.indexOf("@bob"),
        length: "@bob@example.com".length,
        subject: bob.userId,
        label: "bob@example.com",
      },
    ],
  });

  await alice.mutation(api.account.deleteAccount, { confirm: true });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();

  const state = await t.run(async (ctx) => ({
    members: await ctx.db.query("organizationMembers").collect(),
    users: await ctx.db.query("users").collect(),
    task: await ctx.db.get(taskId),
    aliceComment: await ctx.db.get(aliceComment),
    bobComment: await ctx.db.get(bobComment),
  }));
  expect(state.members).toHaveLength(1);
  expect(state.members[0]).toMatchObject({
    userId: bob.userId,
    role: "org:admin",
  });
  expect(state.users.map((user) => user.email)).toEqual(["bob@example.com"]);
  expect(state.task?.assigneeName).toBe(DELETED_NAME);
  expect(state.aliceComment?.authorName).toBe(DELETED_NAME);
  const scrubbed = state.bobComment!;
  expect(scrubbed.body).toBe(`Nice @${DELETED_NAME} and @bob@example.com!`);
  for (const mention of scrubbed.mentions) {
    expect(scrubbed.body.slice(mention.start, mention.start + mention.length)).toBe(
      `@${mention.label}`,
    );
  }
  await expect(alice.query(api.users.me, {})).resolves.toBeNull();
});

test("a workspace the person is alone in is deleted", async () => {
  vi.useFakeTimers();
  const { t, alice } = await setup();
  await addWorkspace(t, {
    organizationId: "org_solo",
    slug: "solo",
    name: "Solo",
  });
  await addMember(t, {
    organizationId: "org_solo",
    userId: alice.userId,
    role: "org:admin",
    displayName: "alice@example.com",
  });
  await alice.mutation(api.account.deleteAccount, { confirm: true });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();

  const solo = await t.run(
    async (ctx) =>
      await ctx.db
        .query("organizations")
        .withIndex("by_slug", (q) => q.eq("slug", "solo"))
        .unique(),
  );
  expect(solo?.state).not.toBe("active");
});
