---
title: Reference
description: Stable error codes, config and local MCP tools for the CLI and MCP.
---

CLI and MCP failures use stable error codes. An `AMBIGUOUS` error lists candidate IDs in `details.matches`, so agents can retry with an exact ID.

## Error codes

```bash
UNAUTHENTICATED                 # run neram login
AUTH_FAILED                     # token rejected; run neram login again
MISSING_CONFIG                  # config fetch failed; check network or env overrides
AMBIGUOUS                       # name matched multiple records; retry with an id from details.matches
NOT_FOUND                       # project or task does not exist
FORBIDDEN                       # caller lacks access
ORGANIZATION_REQUIRED           # choose a workspace and sign in again
CONFIRMATION_REQUIRED           # exact workspace id/slug or confirmation is missing
INCOMPLETE_SUBTASKS             # completing a task with unfinished subtasks; pass confirmIncompleteSubtasks
CASCADE_CONFIRMATION_REQUIRED   # deleting a task with children; pass confirmCascade
VALIDATION                      # bad input shape or value
```

```json
{
  "error": {
    "code": "AMBIGUOUS",
    "message": "Multiple projects matched \"Website\".",
    "details": {
      "matches": [
        { "id": "j57abc...", "name": "Website" },
        { "id": "j57def...", "name": "Website" }
      ]
    }
  }
}
```

## Tool failure shape

A failed MCP tool call returns `isError: true` with `content: [{ type: "text", text: JSON.stringify({ error }) }]`, not a protocol exception. On failure, `neram --json` commands print the same `error` object next to `"ok": false`.

## Config

The public CLI config is at `/.well-known/neram-agent.json` and contains `convexUrl`. For local development only, override it with `NERAM_CONVEX_URL`.

## Local MCP inspection

```bash
npx neram mcp list --json      # tools, resources, resource templates, prompts — no client needed
npx neram mcp serve --port 3030  # loopback-only Streamable HTTP for Inspector testing
npx neram mcp install cursor --write --merge  # opt-in write; print-only by default
```

`mcp serve` listens on `127.0.0.1` only and caps request bodies at 1 MB. `mcp install` prints the client snippet and writes no files unless you pass `--write`. It refuses to overwrite a malformed or unreadable config. Running it again without `--merge` leaves an existing `neram` entry in place.

## Skills

The `neram` skill in `skills/neram/SKILL.md` teaches an agent to use the CLI and MCP tools above instead of browser automation. `skills.sh.json` lists it under "Neram".
