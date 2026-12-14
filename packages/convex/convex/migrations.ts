import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";

// One-time backfill: accounts no longer have names, and Neram shows people by
// email. This rewrites the names stored on older rows to emails, one page of
// one table per run, then schedules the next page. Start it once with
// `npx convex run migrations:namesToEmails`. Running it again is harmless.

const tables = [
  "organizationMembers",
  "tasks",
  "taskComments",
  "sprintTaskEntries",
  "sprintRolloverJobs",
  "organizationActivity",
  "users",
] as const;
type Table = (typeof tables)[number];

const PAGE_SIZE = 100;

/** The email of the user a stored key names, if Neram still knows it. */
async function emailOf(
  ctx: MutationCtx,
  cache: Map<string, string | null>,
  key: string | undefined,
) {
  if (!key) {
    return null;
  }
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const legacy = await ctx.db
    .query("users")
    .withIndex("by_legacy_clerk_user_id", (q) => q.eq("legacyClerkUserId", key))
    .first();
  const id = legacy ? null : ctx.db.normalizeId("users", key);
  const user = legacy ?? (id ? await ctx.db.get(id) : null);
  const email = user?.email ?? null;
  cache.set(key, email);
  return email;
}

/** The fields to patch on `row` so it shows emails, or null when none change. */
async function patchFor(
  ctx: MutationCtx,
  cache: Map<string, string | null>,
  table: Table,
  row: Doc<Table>,
): Promise<Record<string, string | undefined> | null> {
  const patch: Record<string, string | undefined> = {};
  const set = async (
    field: string,
    current: string | undefined,
    key: string | undefined,
    fallback?: string,
  ) => {
    if (current === undefined) {
      return;
    }
    const email = (await emailOf(ctx, cache, key)) ?? fallback;
    if (email && email !== current) {
      patch[field] = email;
    }
  };
  switch (table) {
    case "organizationMembers": {
      const member = row as Doc<"organizationMembers">;
      await set("displayName", member.displayName, member.userId, member.email);
      break;
    }
    case "tasks": {
      const task = row as Doc<"tasks">;
      await set("assigneeName", task.assigneeName, task.assigneeSubject);
      break;
    }
    case "taskComments": {
      const comment = row as Doc<"taskComments">;
      await set("authorName", comment.authorName, comment.authorSubject);
      break;
    }
    case "sprintTaskEntries": {
      const entry = row as Doc<"sprintTaskEntries">;
      await set("actorName", entry.actorName, entry.actorUserId);
      await set("removedByName", entry.removedByName, entry.removedByUserId);
      break;
    }
    case "sprintRolloverJobs": {
      const job = row as Doc<"sprintRolloverJobs">;
      await set("actorName", job.actorName, job.actorUserId);
      break;
    }
    case "organizationActivity": {
      const activity = row as Doc<"organizationActivity">;
      await set("actorName", activity.actorName, activity.actorUserId);
      await set("assigneeName", activity.assigneeName, activity.assigneeUserId);
      break;
    }
    case "users": {
      const user = row as Doc<"users">;
      if (user.name !== undefined) {
        patch.name = undefined;
      }
      break;
    }
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export const namesToEmails = internalMutation({
  args: {
    table: v.optional(v.string()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const table = (args.table ?? tables[0]) as Table;
    if (!tables.includes(table)) {
      throw new Error(`Unknown table ${table}`);
    }
    const page = await ctx.db
      .query(table)
      .paginate({ numItems: PAGE_SIZE, cursor: args.cursor ?? null });
    const cache = new Map<string, string | null>();
    for (const row of page.page) {
      const patch = await patchFor(ctx, cache, table, row);
      if (patch) {
        await ctx.db.patch(row._id, patch);
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.namesToEmails, {
        table,
        cursor: page.continueCursor,
      });
      return null;
    }
    const next = tables[tables.indexOf(table) + 1];
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.namesToEmails, {
        table: next,
      });
    }
    return null;
  },
});
