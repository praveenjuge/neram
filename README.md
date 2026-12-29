# Neram

Neram is a project and task workspace built with Convex and Convex Auth,
TanStack Start on Cloudflare Workers, and native SwiftUI.
Each workspace is a tenant. Projects hold all work. An optional Sprint gives
the workspace one shared focus list across projects.

## Structure

```text
apps/
  web/            TanStack Start, React, and shadcn/ui on Cloudflare Workers —
                  serves the public site (landing + /docs) and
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
- `apps/web/.dev.vars` contains Worker runtime values for local dev. Copy it
  from `.dev.vars.example`.
- `packages/convex/.env.local` names the Convex deployment. Sign-in emails need
  `SITE_URL`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_API_TOKEN` and
  `EMAIL_FROM` set on the deployment with `npx convex env set`.
- On a development deployment, set `SPRINT_REPAIR_CRON` to `off` so the five-minute
  Sprint repair cron does not run there. Leave it unset in production.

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

- Build command: `bun run deploy:convex`. It deploys Convex, then builds the
  site against that deployment, so the backend and site ship together.
- Deploy command: `bun run --cwd apps/web deploy`

The build prerenders the landing page, the docs, and the `llms.txt` and `.md`
files into static assets. The Worker handles `/w`, `/mcp`, `/api/*`, and
`/.well-known/*`.

Configuration is in three places:

- The `CONVEX_DEPLOY_KEY` secret, set as a Workers Builds build variable.
  `convex deploy` provides `VITE_CONVEX_URL`.
- `apps/web/cloudflare.config.ts`, which sets the Worker's domain, assets and
  public runtime values in `env`. Deploys use the `cf` CLI: `cf deploy --prebuilt`.
- The Convex deployment's environment variables for sign-in emails, listed
  under Setup.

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

Debug builds use the development Convex deployment, and Release builds use
production. The deployment URL is a public value in
`apps/apple/Config/*.xcconfig`. Signing in happens inside the app. Neram emails
a 6-digit code, and the app trades that code and a secret only this device
holds for a session. The app keeps the session in the Keychain.
`NeramKit` holds the Convex models and client. Its tests decode
`packages/convex/fixtures`, so a change to a backend response shape fails them.

Workspace links like `https://neram.praveenjuge.com/w/…` open in the app as
Universal Links. `apps/web/src/routes/[.]well-known/apple-app-site-association.ts`
serves the association file. Release builds report crashes to Sentry once
`SENTRY_DSN` is set in `Config/Release.xcconfig`.

To upload an iOS build to TestFlight for internal testers, run fastlane with an
App Store Connect API key that has the Admin role:

```bash
cd apps/apple && bundle install
ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=~/.appstoreconnect/private_keys/AuthKey_….p8 bun run beta
```

The "Apple Release" GitHub workflow does the same from the Actions tab, using
the `ASC_KEY_ID`, `ASC_ISSUER_ID`, and `ASC_KEY_P8` repository secrets.

## Android app

`apps/android` is a Kotlin and Jetpack Compose app for Android 15 and later. It
needs JDK 21 and Android SDK platform 37. Point `JAVA_HOME` and `ANDROID_HOME`
at them, then use the Gradle wrapper or the workspace scripts:

```bash
bun --cwd apps/android run build
bun --cwd apps/android run test
```

Debug builds use the app ID `com.praveenjuge.neram.debug` and the development
Convex deployment. Release builds use production. Signing in opens the web's
`/device` approval page in a Custom Tab. After you approve, the page returns to
`neram://auth`, and the app collects its session with a device code only it
holds. The app encrypts the session with an Android Keystore key. Its unit
tests decode `packages/convex/fixtures`, like the `NeramKit` tests.

## Commands

```bash
bun run check
bun run test
bun run build
```

`bun run check` builds the agent package, then runs `vp check` from
[Vite+](https://viteplus.dev) to check formatting, lint and types across the
JavaScript packages. `bun run lint` and `bun run format` also run swift-format
and ktfmt for the native apps. `bun install` sets up a pre-commit hook that runs
`vp check --fix` on staged files.

## Agent CLI and MCP

The `neram` CLI and MCP server for agents is in `apps/agent`.

```bash
bun install --frozen-lockfile
bunx vp run --filter neram build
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

`neram login` signs in with a device code. It prints a short code and opens
`https://neram.praveenjuge.com/device`, where you sign in, confirm the code, and
pick a workspace. The CLI stores the session in the OS keychain on macOS and
Windows. On Linux, or when no keychain is available, it uses
`~/.config/neram/credentials.json` with `0600` permissions.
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

Send `Authorization: Bearer <access token>` with each hosted MCP call.
`neram token` prints an access token. The public CLI config is at
`https://neram.praveenjuge.com/.well-known/neram-agent.json`.

## License

MIT
