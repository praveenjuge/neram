# Neram CLI

The `neram` package is a CLI and a local stdio MCP server for AI agents and
scripts. Both work in a signed-in user's Neram workspace.

```bash
npx neram login
npx neram whoami
npx neram workspace current --json
npx neram sprint current --json
npx neram mcp
```

Every command prints short, readable text by default. Add `--json` to any
command for machine-readable output. For task, project, Sprint and workspace
commands, that output is the result the matching MCP tool returns. New releases
only add JSON fields, so existing scripts keep working.

- `neram login` shows a one-time code and opens the browser. Pass
  `--no-browser` to print the link instead. You approve the code on the web and
  pick a workspace. The CLI stores the session in the OS keychain on macOS and
  Windows. On Linux, or when no keychain is available, it uses
  `~/.config/neram/credentials.json` with `0600` permissions.
- `neram whoami` shows your name and email, active workspace and role, project
  and open task counts, and the stdio and hosted MCP endpoints.
- `neram token` prints a fresh access token for the hosted MCP endpoint. The
  token is valid for about a minute.
- `neram logout` tries to sign the session out on the server, then clears local
  credentials. It keeps the cached public config for your next login.
- `neram mcp` starts the stateless local stdio MCP server, even when you aren't
  logged in. The handshake and tool listing work without a session, and the
  first tool call returns `UNAUTHENTICATED` as an `isError` result. The server
  refreshes the access token on each request, so a long-running server keeps
  working after a token expires, as long as a refresh token exists.
- `neram mcp install [claude-code|cursor|vscode|opencode|goose]` prints the
  config snippet that adds the server to a client. It writes no files unless you
  add `--write [--merge]`.
- `neram mcp list --json` lists tools, resources, and prompts without a client.
- `neram mcp serve --port 3030` serves local Streamable HTTP for Inspector testing.

## Workspace commands

```bash
neram workspace current
neram workspace list
neram workspace create --name "Acme"     # creates it and switches to it
neram workspace switch <slug>
neram workspace members
neram workspace invite --email member@example.com [--role org:member]
neram workspace role --user-id USER_ID --role org:admin
neram workspace remove-member --user-id USER_ID --organization-id ORG_ID --organization-slug SLUG --confirm
neram workspace delete --organization-id ORG_ID --organization-slug SLUG --confirm

neram sprint current                     # or: backlog
neram sprint history [--limit 20] [--cursor CURSOR]
neram sprint start [--duration 1|2|4|open] [--goal "Outcome"]
neram sprint plan --task-id TASK_ID [TASK_ID...]
neram sprint remove --task-id TASK_ID [TASK_ID...]
neram sprint goal (--goal "Outcome" | --clear)
neram sprint duration --value 1|2|4|open
neram sprint end --confirm

neram daily [--project-limit <n>]        # daily execution digest
neram activity [--limit <n>]             # recent activity feed

neram task list -p <project> [--status <todo|inProgress|done>]
neram task show --task-id <id>
neram task add -p <project> -t <title> [-d <desc>] [--due <yyyy-mm-dd>]
neram task move -t <title> -p <project> --status <status>
neram task done -t <title> -p <project> [--confirm-incomplete-subtasks]
neram task update --task-id <id> [--title <t>] [--description <d>] [--due <date>] [--clear-assignee]
neram task rm --task-id <id> [--confirm-cascade]
neram task move-to --task-id <id> --to-project <name>

neram task subtask list --task-id <id>
neram task subtask add --task-id <id> --title <title>
neram task subtask rename --subtask-id <id> --title <title>
neram task subtask done|reopen --subtask-id <id>
neram task subtask move --subtask-id <id> (--before-id <id> | --after-id <id>)
neram task subtask rm --subtask-id <id>

neram task comment list --task-id <id> [--parent-comment-id <id>] [--limit <n>] [--cursor <cursor>]
neram task comment add --task-id <id> --body 'Hi @[Praveen](subject)'
neram task comment reply --comment-id <id> --body <text>
neram task comment edit --comment-id <id> --body <text>
neram task comment rm --comment-id <id>

neram project list
neram project add --name <name> [--icon <icon>] [--color <color>]
neram project update -p <project> [--name <name>] [--icon <icon>] [--color <color>]
neram project rm --project-id <id>       # id required; purges the project's tasks
neram project summary -p <project>
```

Address tasks and projects by ID with `--task-id` or `--project-id`, or by an
unambiguous name with `--project` or `--title`. An ambiguous name returns an
`AMBIGUOUS` error, and its details list the candidate IDs to retry with.

## MCP tools

Read-only: `daily_brief`, `workspace_status`, `get_workspace`,
`list_workspaces`, `list_workspace_members`, `get_sprint`, `list_sprint_tasks`, `sprint_history`,
`list_projects`, `list_tasks`, `get_task`, `list_subtasks`,
`list_task_comments`, `summarize_project`, `recent_activity`.

Mutations: `capture_task`, `update_task`, `move_task`, `complete_task`,
`move_task_to_project`, `delete_task`, `create_project`, `update_project`,
`delete_project`, `create_subtask`, `rename_subtask`, `set_subtask_completed`,
`reorder_subtask`, `delete_subtask`, `create_comment`, `reply_to_comment`,
`edit_comment`, `delete_comment`.

Resources: `neram://workspace/status`, `neram://sprint/current`,
`neram://projects`, `neram://brief/daily`, `neram://project/{id}`,
`neram://task/{id}`. Prompts: `plan-sprint`, `daily-standup`,
`project-retro`, `triage-capture`.

Workspace and Sprint mutations: `switch_workspace`, `create_workspace`,
`invite_workspace_member`, `update_workspace_member_role`,
`remove_workspace_member`, `delete_workspace`, `plan_sprint_tasks`,
`remove_sprint_tasks`, `update_sprint_goal`, `update_sprint_duration`,
`start_sprint`, and `end_sprint`.

Every tool has annotations that mark it read-only, idempotent or destructive,
and a stable output schema. Member removal and workspace deletion require the
exact workspace ID and slug. Ending a Sprint requires confirmation. A failed
tool call returns an `isError` result with `{ error: { code, message, details } }`,
not a protocol-level exception. Agents can read the candidate IDs in an
`AMBIGUOUS` error and act on the stable error codes. Local and hosted MCP work
in the active workspace of their sign-in. Switch it with
`neram workspace switch <slug>` or the `switch_workspace` tool. A running MCP
server picks up the switch on its next call.

Docs: https://neram.praveenjuge.com/docs
