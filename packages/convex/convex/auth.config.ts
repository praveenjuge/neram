import { convexAuthProvider } from "@convex-dev/auth/server"
import type { AuthConfig } from "convex/server"

declare const process: {
  env: {
    CLERK_FRONTEND_API_URL?: string
    NERAM_CLERK_OAUTH_CLIENT_ID?: string
  }
}

// Clerk stays accepted until every client has moved to Convex Auth. Both
// providers are listed, and `actor()` tells their tokens apart by issuer.
const providers: AuthConfig["providers"] = [
  convexAuthProvider(),
  {
    domain: process.env.CLERK_FRONTEND_API_URL!,
    applicationID: "convex",
  },
]

if (process.env.NERAM_CLERK_OAUTH_CLIENT_ID) {
  providers.push({
    domain: process.env.CLERK_FRONTEND_API_URL!,
    applicationID: process.env.NERAM_CLERK_OAUTH_CLIENT_ID,
  })
}

export default {
  providers,
} satisfies AuthConfig
