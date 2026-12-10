/// <reference types="vite/client" />
import { expect, test } from "vitest"

import {
  addMember,
  addWorkspace,
  signInAs,
  testConvex,
} from "../test-utils/organization"
import { api } from "./_generated/api"

const modules = import.meta.glob("./**/*.ts")

async function setup() {
  const t = testConvex(modules)
  await addWorkspace(t, {
    organizationId: "org_acme",
    slug: "acme",
    name: "Acme",
  })
  for (const [userId, role, displayName] of [
    ["alice", "org:admin", "Alice"],
    ["bob", "org:member", "Bob"],
  ] as const) {
    await addMember(t, {
      organizationId: "org_acme",
      userId,
      role,
      displayName,
    })
  }
  const alice = await signInAs(t, {
    key: "alice",
    name: "Alice",
    email: "alice@example.com",
    organizationId: "org_acme",
  })
  const bob = await signInAs(t, {
    key: "bob",
    name: "Bob",
    email: "bob@example.com",
    organizationId: "org_acme",
  })
  return { t, alice, bob }
}

test("status requires authentication", async () => {
  const t = testConvex(modules)
  await expect(t.query(api.agent.status, {})).rejects.toThrow()
})

test("status returns the caller's identity from the auth token", async () => {
  const { alice } = await setup()
  const status = await alice.query(api.agent.status, {})
  expect(status.identity).toEqual({ name: "Alice", email: "alice@example.com" })
})

test("status reports Organization-wide project counts", async () => {
  const { alice, bob } = await setup()
  await alice.mutation(api.projects.create, { name: "Alpha" })
  await alice.mutation(api.projects.create, { name: "Beta" })
  await bob.mutation(api.projects.create, { name: "Gamma" })

  const aliceStatus = await alice.query(api.agent.status, {})
  expect(aliceStatus).toMatchObject({
    organization: { organizationId: "org_acme", role: "org:admin" },
    workspace: { projects: 3 },
  })

  const bobStatus = await bob.query(api.agent.status, {})
  expect(bobStatus).toMatchObject({
    organization: { organizationId: "org_acme", role: "org:member" },
    workspace: { projects: 3 },
  })
})

test("status totals open (todo + in-progress) tasks, excluding done", async () => {
  const { alice } = await setup()
  const projectId = await alice.mutation(api.projects.create, { name: "Alpha" })

  const todo = await alice.mutation(api.tasks.create, {
    projectId,
    title: "Todo task",
  })
  const inProgress = await alice.mutation(api.tasks.create, {
    projectId,
    title: "Doing task",
  })
  const finished = await alice.mutation(api.tasks.create, {
    projectId,
    title: "Done task",
  })

  await alice.mutation(api.tasks.move, {
    taskId: inProgress,
    status: "inProgress",
  })
  await alice.mutation(api.tasks.move, { taskId: finished, status: "done" })
  // Keep `todo` in the todo column.
  expect(todo).toBeDefined()

  const status = await alice.query(api.agent.status, {})
  // Two open tasks (todo + inProgress); the done task is excluded.
  expect(status.workspace.openTasks).toBe(2)
})
