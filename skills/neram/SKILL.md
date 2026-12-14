---
name: neram
description: Operate Neram workspaces and connect AI agents to Neram. Use when a user wants an agent to sign in to Neram, check its setup, read the daily brief, add, move or complete tasks, summarize projects, plan Sprints, script Neram from a shell or CI with JSON output, or set up Codex, Claude, Cursor or another MCP client with the local stdio server or the hosted endpoint at https://neram.praveenjuge.com/mcp.
---

# Neram

Use the `neram` CLI or the Neram MCP server for Neram work. Don't drive the Neram website with browser automation.

## Sign in

```bash
npx neram login
```

The command prints a short code and opens the Neram sign-in page. The user confirms the code there and picks a workspace. Never ask the user to paste a token.

Run `npx neram doctor --json` before longer automation. It checks the config, the sign-in and MCP readiness.

## CLI

Run `npx neram --help` and `npx neram <command> --help` for the commands and flags.

- Add `--json` when a program or another agent reads the output.
- Pass `--project-id` and `--task-id` when you have them. A project name works only when exactly one project matches it.

## MCP

`npx neram mcp install <client>` prints the config for Claude Code, Cursor, VS Code, opencode or Goose. Add `--write` to write it into the client's config file. `npx neram mcp list` lists the tools, resources and prompts.

For the hosted endpoint at `https://neram.praveenjuge.com/mcp`, send `Authorization: Bearer <token>`. `npx neram token` prints a token that lasts about a minute. A request without a token gets `401`.

Everything an agent does through the CLI or MCP shows up as the signed-in user.
