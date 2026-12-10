---
title: Privacy
description: Neram privacy — how workspace data is handled.
---

Last updated: Aug 19, 2026. This is a minimal, developer-oriented notice for the hosted instance at `neram.praveenjuge.com`. If you self-host Neram, this does not apply beyond your own deployment.

## Data we store

We store your account (email, name, and a password hash if you set a password), workspace memberships, projects, tasks, and Sprint history in Convex. Sign-in and invitation emails are sent with Cloudflare Email Service. Neram does not sell your data.

## Sign-in and tokens

`neram login` uses a one-time device code that you approve in the browser. Tokens live in the OS keychain on macOS and Windows, and in `~/.config/neram/credentials.json` (0600) on Linux or when no keychain is available. Hosted MCP requires a bearer access token per request — we do not persist it server-side.

## Analytics

The marketing site currently runs with no analytics (per launch choice). If we add cookieless analytics later, it will be disclosed here with no cross-site tracking.

## Contact

Questions: open an issue at [github.com/praveenjuge/neram](https://github.com/praveenjuge/neram).
