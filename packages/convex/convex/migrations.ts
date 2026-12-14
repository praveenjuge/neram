import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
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

type Patch = Record<string, string | undefined>;
type SetEmail = (
  field: string,
  current: string | undefined,
  key: string | undefined,
  fallback?: string,
) => Promise<void>;

/**
 * Patches one page of `table` so its rows show emails. `fill` adds the fields
 * to change for a row; rows with nothing to change are left alone.
 */
async function migratePage<T extends Table>(
  ctx: MutationCtx,
  table: T,
  cursor: string | null,
  fill: (row: Doc<T>, set: SetEmail, patch: Patch) => Promise<void>,
) {
  const page = await ctx.db.query(table).paginate({ numItems: PAGE_SIZE, cursor });
  const cache = new Map<string, string | null>();
  for (const row of page.page) {
    const patch: Patch = {};
    const set: SetEmail = async (field, current, key, fallback) => {
      if (current === undefined) {
        return;
      }
      const email = (await emailOf(ctx, cache, key)) ?? fallback;
      if (email && email !== current) {
        patch[field] = email;
      }
    };
    await fill(row, set, patch);
    if (Object.keys(patch).length > 0) {
      const id: Id<Table> = row._id;
      await ctx.db.patch(id, patch);
    }
  }
  return page;
}

async function migrateTablePage(ctx: MutationCtx, table: Table, cursor: string | null) {
  switch (table) {
    case "organizationMembers":
      return await migratePage(ctx, table, cursor, async (member, set) => {
        await set("displayName", member.displayName, member.userId, member.email);
      });
    case "tasks":
      return await migratePage(ctx, table, cursor, async (task, set) => {
        await set("assigneeName", task.assigneeName, task.assigneeSubject);
      });
    case "taskComments":
      return await migratePage(ctx, table, cursor, async (comment, set) => {
        await set("authorName", comment.authorName, comment.authorSubject);
      });
    case "sprintTaskEntries":
      return await migratePage(ctx, table, cursor, async (entry, set) => {
        await set("actorName", entry.actorName, entry.actorUserId);
        await set("removedByName", entry.removedByName, entry.removedByUserId);
      });
    case "sprintRolloverJobs":
      return await migratePage(ctx, table, cursor, async (job, set) => {
        await set("actorName", job.actorName, job.actorUserId);
      });
    case "organizationActivity":
      return await migratePage(ctx, table, cursor, async (activity, set) => {
        await set("actorName", activity.actorName, activity.actorUserId);
        await set("assigneeName", activity.assigneeName, activity.assigneeUserId);
      });
    case "users":
      return await migratePage(ctx, table, cursor, async (user, _set, patch) => {
        if (user.name !== undefined) {
          patch.name = undefined;
        }
      });
  }
}

export const namesToEmails = internalMutation({
  args: {
    table: v.optional(v.string()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const name = args.table ?? tables[0];
    const table = tables.find((t) => t === name);
    if (!table) {
      throw new Error(`Unknown table ${name}`);
    }
    const page = await migrateTablePage(ctx, table, args.cursor ?? null);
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
