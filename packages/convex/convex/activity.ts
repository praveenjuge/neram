import { paginationOptsValidator } from "convex/server";

import { query } from "./_generated/server";
import { requireOrganization } from "./model";

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const access = await requireOrganization(ctx);
    const result = await ctx.db
      .query("organizationActivity")
      .withIndex("by_organization_and_created_at", (q) =>
        q.eq("organizationId", access.organization.organizationId),
      )
      .filter((q) =>
        q.or(
          q.eq(q.field("recipientUserId"), undefined),
          ...access.actor.keys.map((key) => q.eq(q.field("recipientUserId"), key)),
        ),
      )
      .order("desc")
      .paginate(args.paginationOpts);
    return result;
  },
});
