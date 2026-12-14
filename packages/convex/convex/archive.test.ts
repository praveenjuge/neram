/// <reference types="vite/client" />
import type { FunctionReturnType } from "convex/server";
import { expect, test } from "vite-plus/test";

import { api } from "./_generated/api";
import { organizationFixture } from "../test-utils/organization";

const modules = import.meta.glob("./**/*.ts");

type ArchivedResult = FunctionReturnType<typeof api.projects.listArchived>;

const firstPage = { paginationOpts: { numItems: 50, cursor: null } };

test("archiving hides a project from the active lists and shows it in listArchived", async () => {
  const { alice } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, {
    name: "Roadmap",
  });

  await alice.mutation(api.projects.archive, { projectId });

  expect(await alice.query(api.projects.list, {})).toHaveLength(0);
  expect(await alice.query(api.projects.names, {})).toHaveLength(0);

  const archived = await alice.query(api.projects.listArchived, firstPage);
  expect(archived.page).toHaveLength(1);
  expect(archived.page[0]._id).toBe(projectId);
});

test("unarchiving restores a project to the active lists", async () => {
  const { alice } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, {
    name: "Roadmap",
  });
  await alice.mutation(api.projects.archive, { projectId });
  await alice.mutation(api.projects.unarchive, { projectId });

  expect(await alice.query(api.projects.list, {})).toHaveLength(1);
  const archived = await alice.query(api.projects.listArchived, firstPage);
  expect(archived.page).toHaveLength(0);
});

test("archived projects disappear for every Organization member", async () => {
  const { alice, bob } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, {
    name: "Roadmap",
  });
  await alice.mutation(api.projects.archive, { projectId });

  expect(await bob.query(api.projects.list, {})).toHaveLength(0);
  await expect(bob.query(api.projects.listArchived, firstPage)).rejects.toThrow(
    '"code":"FORBIDDEN"',
  );
});

test("only Organization admins can archive or unarchive", async () => {
  const { alice, bob } = await organizationFixture(modules);
  const projectId = await alice.mutation(api.projects.create, {
    name: "Roadmap",
  });
  await expect(bob.mutation(api.projects.archive, { projectId })).rejects.toThrow();
  await expect(bob.mutation(api.projects.unarchive, { projectId })).rejects.toThrow();
});

test("listArchived returns an archived project even behind many newer active projects", async () => {
  const { alice } = await organizationFixture(modules);

  const archivedId = await alice.mutation(api.projects.create, {
    name: "Old archived",
  });
  await alice.mutation(api.projects.archive, { projectId: archivedId });

  for (let i = 0; i < 25; i++) {
    await alice.mutation(api.projects.create, { name: `Active ${i}` });
  }

  const archived = await alice.query(api.projects.listArchived, firstPage);
  expect(archived.page.map((p) => p._id)).toContain(archivedId);
  expect(archived.page).toHaveLength(1);
});

test("listArchived paginates across every archived project", async () => {
  const { alice } = await organizationFixture(modules);

  for (let i = 0; i < 5; i++) {
    const id = await alice.mutation(api.projects.create, { name: `Old ${i}` });
    await alice.mutation(api.projects.archive, { projectId: id });
  }

  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let guard = 0; guard < 10; guard++) {
    const result: ArchivedResult = await alice.query(api.projects.listArchived, {
      paginationOpts: { numItems: 2, cursor },
    });
    for (const project of result.page) {
      seen.add(project._id);
    }
    if (result.isDone) {
      break;
    }
    cursor = result.continueCursor;
  }

  expect(seen.size).toBe(5);
});
