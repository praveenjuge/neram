---
title: Privacy
description: How Neram handles your account and workspace data.
---

Last updated: Dec 10, 2026. This is a minimal, developer-oriented notice for the hosted instance at `neram.praveenjuge.com`. If you self-host Neram, this does not apply beyond your own deployment.

## Data we store

We store your account (your email address), workspace memberships, projects, tasks, and Sprint history in Convex. Sign-in and invitation emails are sent with Cloudflare Email Service. Neram does not sell your data.

## Mobile apps

The iPhone, iPad and Android apps use the same account and workspace data. When an app crashes, it sends a crash report to [Sentry](https://sentry.io): the stack trace, device model, OS version, app version, and your user ID so a crash can be traced to an account. Reports don't include your email, tasks or comments. The apps don't track you across other apps or websites and have no ads.

## Sign-in and tokens

The iPhone and iPad app signs in with a 6-digit code sent to your email, and the Android app signs in through the website. The apps keep their session in the device keychain (iOS) or encrypted storage (Android). `neram login` uses a one-time device code that you approve in the browser. Tokens live in the OS keychain on macOS and Windows, and in `~/.config/neram/credentials.json` (0600) on Linux or when no keychain is available. Hosted MCP requires a bearer access token with each request. We do not store it on the server.

## Deleting your account

You can delete your account in the iPhone and iPad app (avatar menu, **Delete Account…**) or on the web (**Members and Settings**, **Delete Account**). It removes your email address and ends every session. Workspaces where you're the only member are deleted with all their data. In shared workspaces, the content you wrote stays for your teammates but shows "Deleted user" instead of your email.

## Analytics

The marketing site currently runs with no analytics, a choice made at launch. If we add cookieless analytics later, we will disclose it here, and it will not track you across sites.

## Contact

For questions, email [hello@praveenjuge.com](mailto:hello@praveenjuge.com) or open an issue at [github.com/praveenjuge/neram](https://github.com/praveenjuge/neram).
