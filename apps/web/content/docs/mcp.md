---
title: MCP
description: Neram MCP over local stdio or hosted Streamable HTTP, with the same tools on both.
---

Local stdio and hosted Streamable HTTP run the same tools in your workspace. The hosted transport is stateless Streamable HTTP with no session. The server checks the `Mcp-Method` and `Mcp-Name` routing headers against the request body. It negotiates protocol versions up to `2025-11-25`. Full `2026-07-28` support, including `server/discover`, Multi Round-Trip Requests (MRTR) and Tasks, isn't available yet. A failed tool call returns an `isError` result with a stable error code, not a protocol exception.

## Local stdio

Sign in with `neram login` so tool calls can reach your workspace. `neram mcp` starts and completes the handshake even when you aren't logged in. It never starts a sign-in on its own and never exits because of a sign-in problem. Without a session, the first tool call returns an `isError` result with `UNAUTHENTICATED`. The server refreshes the access token on each request.

```bash
npx neram login   # sign in first
npx neram mcp     # stdio server; handshake even without a session
npx neram mcp list --json  # list tools, resources, prompts without a client

# print a client config without writing files (also: cursor, vscode, opencode, goose)
npx neram mcp install claude-code

# write it directly (opt-in; default stays print-only)
npx neram mcp install cursor --write --merge

# local Streamable HTTP for Inspector testing
npx neram mcp serve --port 3030

# Claude Code one-liner
claude mcp add neram -- npx neram mcp
```

```json
{
  "mcpServers": {
    "neram": {
      "command": "npx",
      "args": ["neram", "mcp"]
    }
  }
}
```

## Hosted Streamable HTTP

```bash
# hosted Streamable HTTP; send a fresh access token
curl -s https://neram.praveenjuge.com/mcp \
  -H "Authorization: Bearer $(npx neram token)"
```

Send an access token from `neram token` in the `Authorization: Bearer <token>` header. Tokens last about a minute, so get a new one for each request or batch. Without a valid token, the endpoint returns `401` with `WWW-Authenticate: Bearer`. That is the expected result for an unauthenticated smoke test. `GET /mcp` works without a token and describes the endpoint. The public client config is at `/.well-known/neram-agent.json`.

## Resources

```bash
# static (application-driven context)
neram://workspace/status
neram://sprint/current
neram://projects
neram://brief/daily

# templates
neram://project/{id}
neram://task/{id}
```

## Prompts

```bash
plan-sprint      # triage Backlog into the active Sprint
daily-standup    # assigned work + next actions in 5 bullets
project-retro    # counts, done vs open, stalest work
triage-capture   # capture into the right project
```

## Destructive confirmations

`delete_project` requires an explicit `projectId`. `delete_workspace`, `end_sprint`, and `delete_task` on a task with subtasks or comments require their explicit `confirm*` arguments. Pass them in the call. The server doesn't ask for confirmation mid-call or return task handles, because it doesn't support MRTR or Tasks yet.

## Tools

```bash
# read-only
daily_brief
workspace_status
get_workspace
list_workspaces
list_workspace_members
get_sprint
list_sprint_tasks
sprint_history
list_projects
list_tasks
get_task
list_subtasks
list_task_comments
summarize_project
recent_activity

# mutations
capture_task
update_task
move_task              # optional position for kanban order
complete_task
move_task_to_project
delete_task
create_subtask
rename_subtask
set_subtask_completed
reorder_subtask
delete_subtask
create_comment
reply_to_comment
edit_comment
delete_comment
create_project
update_project
delete_project          # destructive — purges every task
switch_workspace        # changes the active workspace for this sign-in
create_workspace
invite_workspace_member
update_workspace_member_role
remove_workspace_member # destructive — exact workspace confirmation
delete_workspace        # destructive — exact workspace confirmation
plan_sprint_tasks
remove_sprint_tasks
update_sprint_goal
update_sprint_duration
start_sprint
end_sprint              # destructive — unfinished work returns to Backlog

# failures return isError results with:
# { error: { code, message, details } }
```

### IDs vs names

Use project and task IDs in scripts and agents. A lookup by name or title rejects an ambiguous match with an `AMBIGUOUS` error, and `details.matches` lists the candidate IDs.
