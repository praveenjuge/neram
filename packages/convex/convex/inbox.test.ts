/// <reference types="vite/client" />
import { expect, test } from "vite-plus/test";

import { addMember, addWorkspace, signInAs, testConvex } from "../test-utils/organization";
import { api } from "./_generated/api";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = testConvex(modules);
  await addWorkspace(t, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  });
  await addMember(t, {
    organizationId: "org_acme",
    userId: "alice",
    role: "org:admin",
    displayName: "Alice",
  });
  const alice = await signInAs(t, {
    key: "alice",
    email: "alice@example.com",
    organizationId: "org_acme",
  });
  return { t, alice };
}

test("a task added without a project goes to one Inbox", async () => {
  const { alice } = await setup();

  const first = await alice.mutation(api.tasks.create, { title: "Buy milk" });
  const second = await alice.mutation(api.tasks.create, { title: "Call mum" });

  const projects = await alice.query(api.projects.list, {});
  expect(projects.map((project) => project.name)).toEqual(["Inbox"]);
  const inbox = projects[0];
  expect(inbox).toMatchObject({ icon: "inbox", taskCount: 2, todoCount: 2 });

  const tasks = await alice.query(api.tasks.list, { projectId: inbox._id });
  expect(tasks.map((task) => task._id).sort()).toEqual([first, second].sort());
});

test("a task added with a project skips the Inbox", async () => {
  const { alice } = await setup();
  const projectId = await alice.mutation(api.projects.create, { name: "Alpha" });

  await alice.mutation(api.tasks.create, { projectId, title: "Ship it" });

  const projects = await alice.query(api.projects.list, {});
  expect(projects.map((project) => project.name)).toEqual(["Alpha"]);
});

test("archiving the Inbox makes a new one for the next task", async () => {
  const { alice } = await setup();
  await alice.mutation(api.tasks.create, { title: "Old" });
  const [oldInbox] = await alice.query(api.projects.list, {});
  await alice.mutation(api.projects.archive, { projectId: oldInbox._id });

  await alice.mutation(api.tasks.create, { title: "New" });

  const projects = await alice.query(api.projects.list, {});
  expect(projects).toHaveLength(1);
  expect(projects[0]).toMatchObject({ name: "Inbox", taskCount: 1 });
  expect(projects[0]._id).not.toBe(oldInbox._id);
});
