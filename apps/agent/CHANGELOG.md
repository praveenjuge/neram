# Changelog

All notable changes to the `neram` CLI and MCP package. This file follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow SemVer.

## [0.4.0]

Moved to MCP SDK v2. The protocol is unchanged, and the server still negotiates 2025-11-25.

### Changed

- Moved from the single `@modelcontextprotocol/sdk@1.30` package to the separate v2 packages `@modelcontextprotocol/{server,client,node}@2.0.0`, pinned to exact versions.
- Tool input and output schemas and prompt arguments now use zod v4 Standard Schema objects directly. They used to be zod/v3 raw shapes passed through the `zod-compat` helper, which is now removed.
- Renamed `StreamableHTTPServerTransport` to `NodeStreamableHTTPServerTransport`. It is still stateless.
- Bumped the minor version from 0.3.0 to 0.4.0 for the SDK packaging change. Tools, resources and prompts are unchanged.

## [0.3.0]

Aligned with MCP 2026-07-28 and fixed issues found in review.

### Added

- MCP resources (`neram://workspace/status`, `neram://sprint/current`, `neram://projects`, `neram://brief/daily`) and resource templates (`neram://project/{id}`, `neram://task/{id}`).
- MCP prompts: `plan-sprint`, `daily-standup`, `project-retro`, `triage-capture`.
- Stable output schemas on registered tools.
- `neram mcp serve`, a local Streamable HTTP server on loopback only, for Inspector testing.
- `neram mcp list`, which lists tools, resources, resource templates and prompts without a client.
- `neram mcp install --write [--merge]` writes the stdio snippet into a client config file. Without `--write` it only prints the snippet.
- The server validates the `Mcp-Method` and `Mcp-Name` routing headers against the JSON-RPC body. A batch gets an error envelope for each request ID.
- RFC 9728 protected-resource metadata at `/.well-known/oauth-protected-resource`. A `401` response includes a `WWW-Authenticate` header with `resource_metadata`.
- `scripts/live-hosted-handshake.mjs`, an authenticated smoke test for the hosted endpoint. It skips when `NERAM_ID_TOKEN` isn't set.

### Fixed

- `neram mcp` completes the stdio handshake without a session. The first tool call returns `UNAUTHENTICATED` as an `isError` result, and the server no longer exits.
- `mcp list` now includes resource templates (`neram://project/{id}`, `neram://task/{id}`).
- `writeMcpInstall` finds the parent directory with `dirname` and normalizes backslashes. Nested and Windows-style config paths now get their parent directory created, not a directory at the full file path.
- `mcp install --write` refuses to overwrite a malformed or unreadable config. It used to replace it without a warning.

### Changed

- Bumped the minor version from 0.2.1 to 0.3.0 for the new MCP features: resources, prompts, `serve`, `list` and `--write`.
