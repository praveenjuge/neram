---
title: Docs
description: Neram in 5 minutes — projects with an optional shared focus Sprint.
---

Neram is a project and task workspace where workspaces are the tenant. Projects hold the work; one optional Sprint shows what the team is focusing on now. Browser, CLI, and MCP share the same model.

- [CLI reference](/docs/cli): every command, every `--json` payload.
- [MCP reference](/docs/mcp): local stdio and hosted Streamable HTTP.

## Quickstart

```bash
npx neram login          # approve a one-time code in the browser; pick a workspace
npx neram doctor --json  # config, auth, and MCP readiness
npx neram whoami --json  # identity + active workspace + workspace totals
npx neram daily --json   # compact execution digest
```

`neram login` shows a one-time code and opens `/device` in the browser, where you approve it and pick a workspace. The session is stored in the OS keychain on macOS and Windows, and in `~/.config/neram/credentials.json` (`chmod 600`) on Linux or when no keychain is available. `neram workspace switch <slug>` changes the active workspace without signing in again.

## What is a Sprint?

A Sprint is an optional workspace-wide focus window, not another home for tasks. Choose 1, 2, or 4 weeks—or no fixed end—then add a few Backlog tasks. Ending saves committed/completed history and returns unfinished work to Backlog.

## Three surfaces, one model

- **Web**: Kanban board, Sprint view, task detail.
- **CLI**: `neram` on npm. Human text by default, `--json` for agents.
- **MCP**: local stdio or hosted HTTP. Same tools, same auth.

## Next

- [CLI → install, daily work, sprints, tasks](/docs/cli)
- [MCP → stdio vs HTTP, tool list](/docs/mcp)
- [Concepts → workspaces, Sprints, task model](/docs/concepts)

## Config

CLI loads public config from `/.well-known/neram-agent.json`. Override only for local dev with `NERAM_CONVEX_URL`.
