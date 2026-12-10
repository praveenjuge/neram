import auth from "@convex-dev/auth/convex.config"
import authEmail from "@convex-dev/auth/components/email/convex.config"
import authPassword from "@convex-dev/auth/components/password/convex.config"
import { defineApp } from "convex/server"
import { v } from "convex/values"

const app = defineApp({
  env: {
    // Convex Auth: the site the emailed sign-in links open.
    SITE_URL: v.optional(v.string()),
    // Cloudflare Email Sending (REST API).
    CLOUDFLARE_ACCOUNT_ID: v.optional(v.string()),
    CLOUDFLARE_EMAIL_API_TOKEN: v.optional(v.string()),
    EMAIL_FROM: v.optional(v.string()),
  },
})

// Convex Auth v2: the core (sessions) must be mounted as `auth`.
app.use(auth)
app.use(authEmail)
app.use(authPassword)

export default app
