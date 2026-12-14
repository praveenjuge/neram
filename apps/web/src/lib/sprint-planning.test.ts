import { describe, expect, test } from "vite-plus/test"

import { groupBacklogTasks } from "./sprint-planning"

describe("Sprint planning UI model", () => {
  test("groups matching Backlog tasks while preserving project order", () => {
    const tasks = [
      { title: "Second", projectName: "Alpha", position: 20 },
      { title: "First", projectName: "Alpha", position: 10 },
      { title: "Release", projectName: "Beta", position: 5 },
    ]
    expect(groupBacklogTasks(tasks, "alpha")).toEqual([
      ["Alpha", [tasks[1], tasks[0]]],
    ])
    expect(groupBacklogTasks(tasks, "release")).toEqual([["Beta", [tasks[2]]]])
  })
})
