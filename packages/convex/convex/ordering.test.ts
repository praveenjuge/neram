/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { api } from "./_generated/api";
import { organizationFixture } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
});
afterEach(() => {
  vi.useRealTimers();
});

test("projects.list surfaces the most recently updated project first", async () => {
  const { alice } = await organizationFixture(modules);
  const alpha = await alice.mutation(api.projects.create, { name: "Alpha" });
  vi.setSystemTime(2000);
  await alice.mutation(api.projects.create, { name: "Beta" });
  vi.setSystemTime(3000);
  await alice.mutation(api.projects.create, { name: "Gamma" });

  vi.setSystemTime(4000);
  await alice.mutation(api.projects.update, {
    projectId: alpha,
    name: "Alpha v2",
  });

  const list = await alice.query(api.projects.list, {});
  expect(list[0]._id).toBe(alpha);
  expect(list[0].name).toBe("Alpha v2");
});

test("creating a task bumps its project to the top of the list", async () => {
  const { alice } = await organizationFixture(modules);
  await alice.mutation(api.projects.create, { name: "Alpha" });
  vi.setSystemTime(2000);
  const beta = await alice.mutation(api.projects.create, { name: "Beta" });

  vi.setSystemTime(3000);
  await alice.mutation(api.tasks.create, { projectId: beta, title: "Ship it" });

  const list = await alice.query(api.projects.list, {});
  expect(list[0]._id).toBe(beta);
});

test("editing a task bumps its project to the top of the list", async () => {
  const { alice } = await organizationFixture(modules);
  const alpha = await alice.mutation(api.projects.create, { name: "Alpha" });
  const taskId = await alice.mutation(api.tasks.create, {
    projectId: alpha,
    title: "Ship it",
  });
  vi.setSystemTime(2000);
  const beta = await alice.mutation(api.projects.create, { name: "Beta" });
  expect((await alice.query(api.projects.list, {}))[0]._id).toBe(beta);

  vi.setSystemTime(3000);
  await alice.mutation(api.tasks.update, { taskId, title: "Ship it now" });

  const list = await alice.query(api.projects.list, {});
  expect(list[0]._id).toBe(alpha);
});
