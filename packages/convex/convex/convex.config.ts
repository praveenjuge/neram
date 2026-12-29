import auth from "@convex-dev/auth/convex.config";
import authEmail from "@convex-dev/auth/components/email/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    SITE_URL: v.optional(v.string()),
    CLOUDFLARE_ACCOUNT_ID: v.optional(v.string()),
    CLOUDFLARE_EMAIL_API_TOKEN: v.optional(v.string()),
    EMAIL_FROM: v.optional(v.string()),
    REVIEW_EMAIL: v.optional(v.string()),
    REVIEW_CODE: v.optional(v.string()),
    SPRINT_REPAIR_CRON: v.optional(v.string()),
  },
});

app.use(auth);
app.use(authEmail);

export default app;
