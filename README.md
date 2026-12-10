# Neram

Neram is a project and task workspace built with Clerk, Convex, TanStack Start
on Cloudflare Workers, and native SwiftUI.
Clerk Organizations are the canonical tenant. Projects hold all work, while an
optional Sprint gives the workspace one shared focus list across projects.

## Structure

```text
apps/
  web/            TanStack Start, React, and shadcn/ui on Cloudflare Workers —
                  serves the public site (landing + /docs via Fumadocs) and
                  the app at /w
  apple/          Native SwiftUI app for iPhone, iPad, and Mac (iOS/macOS 26+)
packages/
  convex/         Convex functions, generated API, and backend tests
```

## Setup

Install dependencies:

```bash
bun install --frozen-lockfile
```

Create local env files from the examples:

- `apps/web/.env.local` contains browser-safe `VITE_*` values.
- `apps/web/.dev.vars` contains Worker runtime values for local dev, including
  the dev `CLERK_SECRET_KEY` (see `.dev.vars.example`).
- `packages/convex/.env.local` contains Convex and Clerk configuration.

Start development:

```bash
bun run dev
```

`bun run dev` runs the site inside workerd through the Cloudflare Vite plugin,
so local behavior matches production. `bun run preview` serves a production
build the same way.

## Deploying the web app

The site is the `neram` Worker on Cloudflare, served at `neram.praveenjuge.com`.
Workers Builds deploys every push to `main`:

- Build command: `bun run deploy:convex` — deploys Convex, then builds the site
  against it so backend and site ship together.
- Deploy command: `bun run --cwd apps/web deploy`

The landing page, docs, and the `llms.txt` / `.md` dumps are
prerendered into static assets at build time. The Worker handles `/w`, `/mcp`,
`/api/*`, and `/.well-known/*`.

Configuration lives in three places:

- Workers Builds build variables: `VITE_CLERK_PUBLISHABLE_KEY` (public) and
  `CONVEX_DEPLOY_KEY` (secret). `VITE_CONVEX_URL` comes from `convex deploy`.
- `apps/web/wrangler.jsonc` — public Worker runtime values (`vars`).
- The Worker secret `CLERK_SECRET_KEY`
  (`bunx wrangler secret put CLERK_SECRET_KEY` from `apps/web`).

For a local production build (`bun run build`), put `VITE_*` values in
`apps/web/.env.production.local`.

## Apple app

`apps/apple` needs Xcode 27 on an Apple silicon Mac. Open
`apps/apple/Neram.xcodeproj` and run the `Neram` scheme, or use the workspace
scripts:

```bash
bun --cwd apps/apple run build
bun --cwd apps/apple run test
```

Debug builds use the development Convex deployment; Release builds use
production. The URL is a public value in `apps/apple/Config/*.xcconfig`.
Signing in opens the web's `/device` approval page in a web authentication
session; after approval the page returns to `neram://auth` and the app collects
its session with a device code only it holds. The session lives in the Keychain.
`NeramKit` holds the Convex models and client. Its tests decode
`packages/convex/fixtures`, so a backend shape change fails them.

Workspace links (`https://neram.praveenjuge.com/w/…`) open in the app as
Universal Links, served by `apps/web/src/routes/[.]well-known/apple-app-site-association.ts`.
Release builds report crashes to Sentry once `SENTRY_DSN` is set in
`Config/Release.xcconfig`.

To upload an iOS build to TestFlight for internal testers, run fastlane with an
App Store Connect API key (Admin role):

```bash
cd apps/apple && bundle install
ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=~/.appstoreconnect/private_keys/AuthKey_….p8 bun run beta
```

The "Apple Release" GitHub workflow does the same from the Actions tab, using
the `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `ASC_KEY_P8` repository secrets.

## Android app

`apps/android` is a Kotlin and Jetpack Compose app (Android 15+). It needs JDK 21
and the Android SDK (platform 37); point `JAVA_HOME` and `ANDROID_HOME` at them,
then use the Gradle wrapper or the workspace scripts:

```bash
bun --cwd apps/android run build
bun --cwd apps/android run test
```

Debug builds (`com.praveenjuge.neram.debug`) use the development Convex
deployment; release builds use production. Sign-in works like the Apple app's,
in a Custom Tab, and the session is encrypted with an Android Keystore key. Its
unit tests decode `packages/convex/fixtures`, like `NeramKit`.

## Commands

```bash
bun run lint
bun run test
bun run typecheck
bun run build
```

## Agent CLI and MCP

Neram includes a workspace-first agent package at `apps/agent`.

```bash
bun install --frozen-lockfile
bun --cwd apps/agent run build
neram login
neram workspace current --json
neram workspace switch
neram sprint current --json
neram sprint start --duration 2 --goal "Ship the cutover" --json
neram sprint plan --task-id TASK_ID --json
neram doctor --json
neram daily --json
neram task add --project "Project name" --title "Follow up" --json
neram task move --task-id TASK_ID --status inProgress --json
neram task done --task-id TASK_ID --json
neram project summary --project "Project name" --json
neram mcp
```

`neram login` uses a device code: it prints a short code and opens
`https://neram.praveenjuge.com/device`, where you sign in, confirm the code, and
pick a workspace. The session is stored in the OS keychain on macOS and Windows,
and in `~/.config/neram/credentials.json` with `0600` permissions elsewhere.
`neram workspace switch` changes the CLI's workspace without signing in again.

MCP clients can use the local stdio server:

```json
{
  "mcpServers": {
    "neram": {
      "command": "neram",
      "args": ["mcp"]
    }
  }
}
```

The hosted Streamable HTTP MCP endpoint is:

```text
https://neram.praveenjuge.com/mcp
```

Pass `Authorization: Bearer <access token>` for hosted MCP calls; `neram token`
prints one. Public CLI
configuration is served from `https://neram.praveenjuge.com/.well-known/neram-agent.json`.

## License

MIT
