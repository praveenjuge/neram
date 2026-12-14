---
title: Docs
description: Learn Neram in 5 minutes: projects, tasks and one optional shared Sprint.
---

Neram is a project and task workspace. Each workspace is a tenant. Projects hold the work, and one optional Sprint shows what the team is focused on now. The web app, the CLI and MCP all use the same data model.

- The [CLI reference](/docs/cli) covers the commands and their `--json` output.
- The [MCP reference](/docs/mcp) covers local stdio and hosted Streamable HTTP.

## Quickstart

```bash
npx neram login          # approve a one-time code in the browser; pick a workspace
npx neram doctor --json  # config, auth, and MCP readiness
npx neram whoami --json  # identity + active workspace + workspace totals
npx neram daily --json   # compact execution digest
```

`neram login` shows a one-time code and opens `/device` in the browser, where you approve it and pick a workspace. The CLI stores the session in the OS keychain on macOS and Windows. On Linux, or when no keychain is available, it uses `~/.config/neram/credentials.json`, set to `chmod 600`. `neram workspace switch <slug>` changes the active workspace without signing in again.

## What is a Sprint?

A Sprint is an optional, workspace-wide period of focus. Tasks still belong to their projects. Choose 1, 2 or 4 weeks, or no fixed end, then add a few Backlog tasks. Ending a Sprint saves which tasks were committed and completed, and returns unfinished work to Backlog.

## Web, CLI and MCP

- The web app has the board, the Sprint view and task details.
- The CLI is `neram` on npm. It prints readable text by default, and JSON for agents with `--json`.
- The MCP server runs locally over stdio or hosted over HTTP. Both have the same tools and use the same sign-in.

## Next

- [CLI](/docs/cli): install, daily work, Sprints and tasks
- [MCP](/docs/mcp): stdio, hosted HTTP and the tool list
- [Concepts](/docs/concepts): workspaces, Sprints and the task model

## Config

The CLI loads its public config from `/.well-known/neram-agent.json`. For local development only, override the Convex URL with `NERAM_CONVEX_URL`.
