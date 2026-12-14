import { convexAuthProvider } from "@convex-dev/auth/server";
import type { AuthConfig } from "convex/server";

// Convex Auth is the only identity provider: the web app, the CLI and MCP, and
// the Apple and Android apps all sign in with its sessions.
export default {
  providers: [convexAuthProvider()],
} satisfies AuthConfig;
