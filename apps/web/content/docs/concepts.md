---
title: Concepts
description: How Neram models workspaces, Sprints, projects and tasks.
---

This page covers how Neram organizes work. Each workspace is a tenant. Projects hold the work, and one optional Sprint is a temporary focus list.

## Workspaces

Every project, task, and Sprint belongs to one workspace. Members have the role `org:admin` or `org:member`. Each sign-in, whether a browser tab, the CLI or MCP, has its own active workspace. Switching one doesn't change the others.

:::note
Destructive workspace operations, like `remove-member` and `delete_workspace`, need both the workspace ID and slug to match. This stops you from changing the wrong workspace by mistake.
:::

## Sprints

Sprints are workspace-wide and optional. A workspace has one active Sprint or none. Tasks outside the Sprint are in Backlog, and every task stays in its project.

```bash
npx neram sprint start --duration 2 --goal "Ship the cutover"
npx neram sprint plan --task-id TASK_ID
npx neram sprint current --json
```

New tasks always start in Backlog. Use `sprint plan` to add existing tasks to the Sprint, and `sprint remove` to send them back. Moving a task to `inProgress` or `done` also adds it to the active Sprint. When a Sprint ends, Neram saves which tasks were committed and completed, and unfinished work returns to Backlog. The next Sprint starts empty.

## Tasks and the board

Tasks belong to a project. A task has a `title`, an optional `description`, a `status` of `todo`, `inProgress` or `done`, an `assignee`, a `dueDate` and a board `position`. It can also be in the active Sprint. Moving a task to another project or status keeps the same task ID. Deleting a task removes it permanently.

```bash
npx neram task move --task-id TASK_ID --status inProgress --position 1.5
npx neram task move --task-id TASK_ID --status done
# status: todo | inProgress | done
# position: fractional kanban order; omit to append
```

### Projects

A project has a `name`, an `icon` and a `color`. Only workspace admins can archive or unarchive a project. Agents can call `summarize_project` for a compact summary: the project, up to 80 of its tasks, and task counts by status.

### Daily brief

`daily_brief`, or `neram daily --json` in the CLI, returns a compact digest: the project count, your open assigned tasks, open tasks across projects, recent activity and suggested next actions. Call it first to get workspace context in one request.
