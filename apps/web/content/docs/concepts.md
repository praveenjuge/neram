---
title: Concepts
description: Neram concepts — workspaces, Sprints, projects, tasks.
---

How Neram models work: workspaces as tenants, projects as the home for work, and one optional Sprint as a temporary focus list.

## Workspaces

Every project, task, and Sprint belongs to one workspace. Members have the role `org:admin` or `org:member`. Each sign-in (browser tab, CLI, MCP) has its own active workspace; switching one does not move the others.

:::note
Canon: workspace id + slug must both match for destructive workspace operations (`remove-member`, `delete_workspace`). The confirmation prevents cross-workspace mistakes.
:::

## Sprints

Sprints are workspace-wide and optional. A workspace has either one active Sprint or none. Tasks outside it stay in Backlog, and projects remain their permanent home.

```bash
npx neram sprint start --duration 2 --goal "Ship the cutover"
npx neram sprint plan --task-id TASK_ID
npx neram sprint current --json
```

New tasks always begin in Backlog. Use `sprint plan` to focus existing work and `sprint remove` to return it. Starting work also joins the active Sprint automatically. When a Sprint ends, its committed/completed snapshot is saved and unfinished work returns to Backlog; the next Sprint starts empty.

## Tasks & Board

Tasks belong to a project. They have `title`, optional `description`, `status` (`todo` / `inProgress` / `done`), `assignee`, `dueDate`, optional active Sprint membership, and kanban `position`. Moving a task between projects or statuses preserves identity; deleting is hard-delete.

```bash
npx neram task move --task-id TASK_ID --status inProgress --position 1.5
npx neram task move --task-id TASK_ID --status done
# status: todo | inProgress | done
# position: fractional kanban order; omit to append
```

### Projects

Projects have `name`, `icon`, `color`, and role-aware archived state. Agents can call `summarize_project` to get compact LLM context: project + sampled tasks.

### Daily brief

`daily_brief` (CLI: `neram daily --json`) returns a compact digest: totals, Sprint goals, overdue, and recent activity. It's the cheapest call for an agent loop.
