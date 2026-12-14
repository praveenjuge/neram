import { v } from "convex/values";
import type { Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { normalizeEmail } from "./emailAddress";

const PAGE_SIZE = 100;

type NamedTable =
  | "organizationMembers"
  | "tasks"
  | "taskComments"
  | "sprintTaskEntries"
  | "sprintRolloverJobs"
  | "organizationActivity"
  | "workspaceInvitations"
  | "organizationJobs";

const runArgs = {
  runId: v.optional(v.id("migrationRuns")),
  step: v.optional(v.number()),
  cursor: v.optional(v.union(v.string(), v.null())),
  dryRun: v.optional(v.boolean()),
};
const runArgsObject = v.object(runArgs);
type RunArgs = Infer<typeof runArgsObject>;

type Step = {
  table: TableNames;
  run: (cursor: string | null) => Promise<{
    changed: number;
    skipped: number;
    isDone: boolean;
    continueCursor: string;
  }>;
};

function step<T extends TableNames>(
  ctx: MutationCtx,
  table: T,
  fix: (row: Doc<T>) => Promise<boolean>,
): Step {
  return {
    table,
    run: async (cursor) => {
      const page = await ctx.db.query(table).paginate({ numItems: PAGE_SIZE, cursor });
      let changed = 0;
      for (const row of page.page) {
        if (await fix(row)) {
          changed += 1;
        }
      }
      return { changed, skipped: 0, isDone: page.isDone, continueCursor: page.continueCursor };
    },
  };
}

async function drive(
  ctx: MutationCtx,
  name: string,
  steps: Array<Step>,
  args: RunArgs,
): Promise<RunArgs | null> {
  const now = Date.now();
  const runId =
    args.runId ??
    (await ctx.db.insert("migrationRuns", {
      name,
      dryRun: args.dryRun ?? false,
      status: "running",
      tables: [],
      startedAt: now,
      updatedAt: now,
    }));
  const run = await ctx.db.get(runId);
  if (!run || run.name !== name) {
    throw new Error(`${name} has no run ${runId}`);
  }
  const index = args.step ?? 0;
  const current = steps.at(index);
  if (!current) {
    throw new Error(`${name} has no step ${index}`);
  }
  const page = await current.run(args.cursor ?? null);
  const tables = [...run.tables];
  const counts = tables.at(index) ?? { table: current.table, changed: 0, skipped: 0 };
  tables[index] = {
    table: current.table,
    changed: counts.changed + page.changed,
    skipped: counts.skipped + page.skipped,
  };
  const finished = page.isDone && index + 1 >= steps.length;
  await ctx.db.patch(runId, {
    tables,
    status: finished ? "done" : "running",
    updatedAt: now,
    ...(finished ? { finishedAt: now } : null),
  });
  if (!page.isDone) {
    return { runId, step: index, cursor: page.continueCursor, dryRun: args.dryRun };
  }
  return finished ? null : { runId, step: index + 1, dryRun: args.dryRun };
}

export async function rekeyMembership(
  ctx: MutationCtx,
  member: Doc<"organizationMembers">,
  to: string,
) {
  const existing = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization_and_user", (q) =>
      q.eq("organizationId", member.organizationId).eq("userId", to),
    )
    .unique();
  if (!existing) {
    await ctx.db.patch(member._id, { userId: to });
    return;
  }
  if (member.role === "org:admin" && existing.role !== "org:admin") {
    await ctx.db.patch(existing._id, { role: "org:admin" });
  }
  await ctx.db.delete(member._id);
}

export const userKeysToIds = internalMutation({
  args: {
    ...runArgs,
    from: v.string(),
    to: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const { from, to } = args;
    const idFor = async (key: string | undefined) => (key === from ? to : undefined);
    const rekey = async (id: Id<NamedTable>, fields: Record<string, string | undefined>) => {
      const patch: Record<string, string> = {};
      for (const [field, key] of Object.entries(fields)) {
        const id = await idFor(key);
        if (id !== undefined) {
          patch[field] = id;
        }
      }
      if (Object.keys(patch).length === 0) {
        return false;
      }
      if (apply) {
        await ctx.db.patch(id, patch);
      }
      return true;
    };
    const next = await drive(
      ctx,
      "userKeysToIds",
      [
        step(ctx, "organizationMembers", async (member) => {
          const id = await idFor(member.userId);
          if (id === undefined) {
            return false;
          }
          if (apply) {
            await rekeyMembership(ctx, member, id);
          }
          return true;
        }),
        step(ctx, "tasks", async (task) =>
          rekey(task._id, { assigneeSubject: task.assigneeSubject }),
        ),
        step(ctx, "taskComments", async (comment) => {
          const authorSubject = await idFor(comment.authorSubject);
          let mentionsChanged = false;
          const mentions = [];
          for (const mention of comment.mentions) {
            const subject = await idFor(mention.subject);
            mentionsChanged ||= subject !== undefined;
            mentions.push(subject === undefined ? mention : { ...mention, subject });
          }
          if (authorSubject === undefined && !mentionsChanged) {
            return false;
          }
          if (apply) {
            await ctx.db.patch(comment._id, {
              ...(authorSubject !== undefined ? { authorSubject } : null),
              ...(mentionsChanged ? { mentions } : null),
            });
          }
          return true;
        }),
        step(ctx, "sprintTaskEntries", async (entry) =>
          rekey(entry._id, {
            actorUserId: entry.actorUserId,
            removedByUserId: entry.removedByUserId,
          }),
        ),
        step(ctx, "sprintRolloverJobs", async (job) =>
          rekey(job._id, { actorUserId: job.actorUserId }),
        ),
        step(ctx, "organizationActivity", async (row) =>
          rekey(row._id, {
            actorUserId: row.actorUserId,
            recipientUserId: row.recipientUserId,
            assigneeUserId: row.assigneeUserId,
          }),
        ),
        step(ctx, "workspaceInvitations", async (row) =>
          rekey(row._id, { invitedBy: row.invitedBy }),
        ),
        step(ctx, "organizationJobs", async (job) =>
          rekey(job._id, { targetUserId: job.targetUserId }),
        ),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.userKeysToIds, { ...next, from, to });
    }
    return null;
  },
});

export const dropLegacyClerkIds = internalMutation({
  args: runArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const next = await drive(
      ctx,
      "dropLegacyClerkIds",
      [
        step(ctx, "users", async (user) => {
          const from = user.legacyClerkUserId;
          if (from === undefined) {
            return false;
          }
          if (!apply) {
            return true;
          }
          const email = user.email;
          if (email) {
            const imports = await ctx.db
              .query("clerkImports")
              .withIndex("by_email", (q) => q.eq("email", normalizeEmail(email)))
              .take(10);
            for (const row of imports) {
              if (row.clerkUserId === from) {
                await ctx.db.delete(row._id);
              }
            }
          }
          await ctx.db.patch(user._id, { legacyClerkUserId: undefined });
          await ctx.scheduler.runAfter(0, internal.migrations.userKeysToIds, {
            from,
            to: user._id,
          });
          return true;
        }),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.dropLegacyClerkIds, next);
    }
    return null;
  },
});
