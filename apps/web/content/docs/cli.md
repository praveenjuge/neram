---
title: CLI
description: Neram CLI reference — login, daily, tasks, projects, sprints.
---

Package `neram` on npm. Commands print human text by default; add `--json` for the exact, backward-compatible payload. Prefer ids (`--task-id`, `--project-id`) for automation.

## Sign in and check readiness

```bash
npx neram login          # approve a one-time code in the browser; pick a workspace
# fallback: ~/.config/neram/credentials.json (chmod 600)
npx neram doctor --json  # config, auth, and MCP readiness
npx neram whoami --json  # identity + active workspace + workspace totals
npx neram token          # print a fresh access token for hosted MCP
npx neram logout         # sign out on the server, then clear creds
```

```json
{
  "ok": true,
  "identity": { "name": "Ada Lovelace", "email": "ada@example.com" },
  "organization": {
    "organizationId": "org_123",
    "slug": "acme",
    "name": "Acme",
    "role": "org:admin"
  },
  "workspace": {
    "projects": 8,
    "openTasks": 12
  }
}
```

Use `--project-id` for exact ids. `--project` only when the name is unambiguous; the CLI rejects ambiguous matches with `AMBIGUOUS` and `details.matches`.

## Daily work

```bash
npx neram daily --json                    # compact execution digest
npx neram brief --project-limit 5 --json  # alias for daily
npx neram activity --limit 20 --json      # recent activity feed
```

## Tasks

```bash
npx neram task list --project "Project name" --status inProgress
npx neram task add --project "Project name" --title "Follow up" --due 2026-02-01
npx neram task move --task-id TASK_ID --status inProgress
npx neram task move --task-id TASK_ID --status inProgress --position 1.5  # kanban order
npx neram task done --task-id TASK_ID
npx neram task done --task-id TASK_ID --confirm-incomplete-subtasks
npx neram task update --task-id TASK_ID --title "New title" --clear-assignee
npx neram task update --project "Project name" --task-title "Old title" --title "New title"
npx neram task move-to --task-id TASK_ID --to-project "Other project"
npx neram task rm --task-id TASK_ID
npx neram task rm --task-id TASK_ID --confirm-cascade
```

## Projects

```bash
npx neram project list --json
npx neram project add --name "Project name" --icon rocket --color blue
npx neram project update --project "Project name" --name "Renamed"
npx neram project summary --project "Project name" --json
npx neram project rm --project-id PROJECT_ID   # id required; purges tasks
```

## Workspaces

Workspaces are the boundary for projects, tasks, and Sprints. Switching changes the active workspace for this sign-in; a running MCP server picks it up on its next call.

```bash
npx neram workspace current --json
npx neram workspace list --json
npx neram workspace create --name "Acme"   # creates it and switches to it
npx neram workspace switch acme
npx neram workspace members --json
npx neram workspace invite --email member@example.com --role org:member
npx neram workspace role --user-id USER_ID --role org:admin
npx neram workspace remove-member --user-id USER_ID --organization-id ORG_ID --organization-slug SLUG --confirm
npx neram workspace delete --organization-id ORG_ID --organization-slug SLUG --confirm
```

## Sprints

```bash
npx neram sprint current --json          # or: backlog
npx neram sprint history --limit 20 --json
npx neram sprint start --duration 2 --goal "Ship the cutover"
npx neram sprint plan --task-id TASK_ID
npx neram sprint remove --task-id TASK_ID
npx neram sprint goal --goal "Ship the cutover"
npx neram sprint duration --value 1      # 1, 2, 4, or open
npx neram sprint end --confirm
```

### Notes

`neram task move` accepts an optional `--position` for kanban order. Sprints are workspace-wide and optional; a workspace can have only one active Sprint.

Completing a task with unfinished subtasks returns `INCOMPLETE_SUBTASKS` unless you pass `--confirm-incomplete-subtasks` (also accepted by `task move --status done`). Deleting a task that still has subtasks or comments returns `CASCADE_CONFIRMATION_REQUIRED` unless you pass `--confirm-cascade`.
