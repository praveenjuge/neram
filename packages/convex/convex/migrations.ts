import { v } from "convex/values";
import type { Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { isReviewCode, isUsedUp } from "./emailCode";
import { getSettings } from "./sprintModel";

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

type Outcome = "changed" | "unchanged" | "skipped";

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
  fix: (row: Doc<T>) => Promise<boolean | Outcome>,
): Step {
  return {
    table,
    run: async (cursor) => {
      const page = await ctx.db.query(table).paginate({ numItems: PAGE_SIZE, cursor });
      let changed = 0;
      let skipped = 0;
      for (const row of page.page) {
        const outcome = await fix(row);
        if (outcome === true || outcome === "changed") {
          changed += 1;
        } else if (outcome === "skipped") {
          skipped += 1;
        }
      }
      return { changed, skipped, isDone: page.isDone, continueCursor: page.continueCursor };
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

function nonEmpty(pairs: Array<[string, string | undefined]>) {
  const patch: Record<string, string> = {};
  for (const [field, value] of pairs) {
    if (value !== undefined) {
      patch[field] = value;
    }
  }
  return patch;
}

export const retireClerkJobs = internalMutation({
  args: runArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const next = await drive(
      ctx,
      "retireClerkJobs",
      [
        step(ctx, "organizationJobs", async (job) => {
          const clerk = job.phase === "clerk";
          if (!clerk && job.externalDeletion === undefined) {
            return false;
          }
          if (apply) {
            await ctx.db.patch(job._id, {
              ...(clerk ? { phase: "jobs" } : null),
              externalDeletion: undefined,
            });
            if (clerk && job.kind === "workspace_deletion" && job.status === "running") {
              await ctx.scheduler.runAfter(0, internal.organizationJobs.purgeWorkspace, {
                jobId: job._id,
              });
            }
          }
          return true;
        }),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.retireClerkJobs, next);
    }
    return null;
  },
});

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

export const namesToEmails = internalMutation({
  args: runArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const cache = new Map<string, string | null>();
    const emailFor = async (
      current: string | undefined,
      key: string | undefined,
      fallback?: string,
    ) => {
      if (current === undefined) {
        return undefined;
      }
      const email = (await emailOf(ctx, cache, key)) ?? fallback;
      return email && email !== current ? email : undefined;
    };
    const save = async (id: Id<NamedTable>, patch: Record<string, string>) => {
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
      "namesToEmails",
      [
        step(ctx, "organizationMembers", async (member) =>
          save(
            member._id,
            nonEmpty([
              ["displayName", await emailFor(member.displayName, member.userId, member.email)],
            ]),
          ),
        ),
        step(ctx, "tasks", async (task) =>
          save(
            task._id,
            nonEmpty([["assigneeName", await emailFor(task.assigneeName, task.assigneeSubject)]]),
          ),
        ),
        step(ctx, "taskComments", async (comment) =>
          save(
            comment._id,
            nonEmpty([["authorName", await emailFor(comment.authorName, comment.authorSubject)]]),
          ),
        ),
        step(ctx, "sprintTaskEntries", async (entry) =>
          save(
            entry._id,
            nonEmpty([
              ["actorName", await emailFor(entry.actorName, entry.actorUserId)],
              ["removedByName", await emailFor(entry.removedByName, entry.removedByUserId)],
            ]),
          ),
        ),
        step(ctx, "sprintRolloverJobs", async (job) =>
          save(job._id, nonEmpty([["actorName", await emailFor(job.actorName, job.actorUserId)]])),
        ),
        step(ctx, "organizationActivity", async (activity) =>
          save(
            activity._id,
            nonEmpty([
              ["actorName", await emailFor(activity.actorName, activity.actorUserId)],
              ["assigneeName", await emailFor(activity.assigneeName, activity.assigneeUserId)],
            ]),
          ),
        ),
        step(ctx, "users", async (user) => {
          if (user.name === undefined) {
            return false;
          }
          if (apply) {
            await ctx.db.patch(user._id, { name: undefined });
          }
          return true;
        }),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.namesToEmails, next);
    }
    return null;
  },
});

const currentActivityType = {
  "sprint.rolled_over": "sprint.ended",
  "sprint.early_closed": "sprint.ended",
  "sprint.cadence_changed": "sprint.duration_changed",
} as const;

function isLegacyActivityType(type: string): type is keyof typeof currentActivityType {
  return Object.hasOwn(currentActivityType, type);
}

export const legacyActivityTypes = internalMutation({
  args: runArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const next = await drive(
      ctx,
      "legacyActivityTypes",
      [
        step(ctx, "organizationActivity", async (row) => {
          if (!isLegacyActivityType(row.type)) {
            return false;
          }
          if (apply) {
            await ctx.db.patch(row._id, { type: currentActivityType[row.type] });
          }
          return true;
        }),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.legacyActivityTypes, next);
    }
    return null;
  },
});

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
    from: v.optional(v.string()),
    to: v.optional(v.id("users")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const { from, to } = args;
    const cache = new Map<string, string | null>();
    const idFor = async (key: string | undefined) => {
      if (key === undefined) {
        return undefined;
      }
      if (from !== undefined || to !== undefined) {
        return key === from ? to : undefined;
      }
      const cached = cache.get(key);
      if (cached !== undefined) {
        return cached ?? undefined;
      }
      const user = await ctx.db
        .query("users")
        .withIndex("by_legacy_clerk_user_id", (q) => q.eq("legacyClerkUserId", key))
        .first();
      cache.set(key, user?._id ?? null);
      return user?._id;
    };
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

const SYSTEM_ACTOR = { userId: "system", name: "Neram" };

export const repairSprintPlacement = internalMutation({
  args: runArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const now = Date.now();
    const closing = new Map<string, boolean>();
    const isClosing = async (organizationId: string) => {
      const cached = closing.get(organizationId);
      if (cached !== undefined) {
        return cached;
      }
      const settings = await getSettings(ctx, organizationId);
      const running = settings?.rolloverStatus === "running";
      closing.set(organizationId, running);
      return running;
    };
    const activeEntry = async (sprintId: Id<"sprints">, taskId: Id<"tasks">) =>
      await ctx.db
        .query("sprintTaskEntries")
        .withIndex("by_sprint_task_and_removed", (q) =>
          q.eq("sprintId", sprintId).eq("taskId", taskId).eq("removedAt", undefined),
        )
        .first();
    const next = await drive(
      ctx,
      "repairSprintPlacement",
      [
        step(ctx, "tasks", async (task) => {
          if (!task.currentSprintId) {
            return false;
          }
          if (await isClosing(task.organizationId)) {
            return "skipped";
          }
          const sprint = await ctx.db.get(task.currentSprintId);
          const project = await ctx.db.get(task.projectId);
          if (sprint?.state === "current" && (await activeEntry(sprint._id, task._id))) {
            return false;
          }
          if (!apply) {
            return true;
          }
          if (sprint?.state !== "current" || !project) {
            await ctx.db.patch(task._id, { currentSprintId: undefined });
            return true;
          }
          await ctx.db.insert("sprintTaskEntries", {
            organizationId: task.organizationId,
            sprintId: sprint._id,
            taskId: task._id,
            projectId: project._id,
            projectNameSnapshot: project.name,
            taskTitleSnapshot: task.title,
            origin: "planned",
            actorUserId: SYSTEM_ACTOR.userId,
            actorName: SYSTEM_ACTOR.name,
            addedAt: now,
          });
          return true;
        }),
        step(ctx, "sprintTaskEntries", async (entry) => {
          if (entry.removedAt !== undefined) {
            return false;
          }
          if (await isClosing(entry.organizationId)) {
            return "skipped";
          }
          const sprint = await ctx.db.get(entry.sprintId);
          if (sprint?.state === "closed") {
            return false;
          }
          const task = await ctx.db.get(entry.taskId);
          if (sprint && task?.currentSprintId === entry.sprintId) {
            return false;
          }
          if (apply) {
            await ctx.db.patch(entry._id, {
              removedAt: now,
              removedByUserId: SYSTEM_ACTOR.userId,
              removedByName: SYSTEM_ACTOR.name,
              removalReason: "repaired",
            });
          }
          return true;
        }),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.repairSprintPlacement, next);
    }
    return null;
  },
});

export const emailCodeStates = internalMutation({
  args: runArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const apply = !args.dryRun;
    const next = await drive(
      ctx,
      "emailCodeStates",
      [
        step(ctx, "emailCodes", async (row) => {
          if (row.kind !== undefined && row.state !== undefined) {
            return false;
          }
          if (apply) {
            await ctx.db.patch(row._id, {
              kind: isReviewCode(row) ? "review" : "email",
              state: isUsedUp(row) ? "used" : "pending",
            });
          }
          return true;
        }),
      ],
      args,
    );
    if (next) {
      await ctx.scheduler.runAfter(0, internal.migrations.emailCodeStates, next);
    }
    return null;
  },
});
