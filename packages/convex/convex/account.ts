import { v } from "convex/values";

import { components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { caller } from "./model";
import { removeMember } from "./organizations";

// Deleting an account (App Store guideline 5.1.1(v) asks for it in the app).
//
// - A workspace the person is the only member of is deleted with everything
//   in it (removing the last member starts the workspace purge).
// - In a shared workspace where they are the only admin, the longest-standing
//   other member becomes admin first, so the team keeps its work.
// - Their comments, activity, Sprint history and finished tasks stay, but
//   every copy of their email in them reads DELETED_NAME instead.
// - Their sessions, verified emails and user row are deleted.

export const DELETED_NAME = "Deleted user";
const TASK_BATCH = 20;
const ROW_BATCH = 100;

async function handOverAdmin(ctx: MutationCtx, membership: Doc<"organizationMembers">) {
  if (membership.role !== "org:admin") {
    return;
  }
  const members = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organization", (q) => q.eq("organizationId", membership.organizationId))
    .take(500);
  const others = members.filter((member) => member._id !== membership._id);
  if (others.length === 0) {
    return;
  }
  if (others.some((member) => member.role === "org:admin")) {
    return;
  }
  const oldest = others.reduce((a, b) => (b.createdAt < a.createdAt ? b : a));
  await ctx.db.patch(oldest._id, { role: "org:admin", updatedAt: Date.now() });
}

export const deleteAccount = mutation({
  args: { confirm: v.literal(true) },
  returns: v.null(),
  handler: async (ctx) => {
    const who = await caller(ctx);
    const { user } = who;
    const key = who.userId;

    const memberships = await ctx.db
      .query("organizationMembers")
      .withIndex("by_user", (q) => q.eq("userId", key))
      .take(500);
    for (const membership of memberships) {
      const others = await ctx.db
        .query("organizationMembers")
        .withIndex("by_organization", (q) => q.eq("organizationId", membership.organizationId))
        .take(2);
      const shared = others.length > 1;
      await handOverAdmin(ctx, membership);
      await removeMember(ctx, membership.organizationId, key);
      // A solo workspace is purged, so there is nothing left to rename.
      if (shared) {
        await ctx.scheduler.runAfter(0, internal.account.anonymize, {
          organizationId: membership.organizationId,
          userKey: key,
          phase: "tasks",
        });
      }
    }

    const chosen = await ctx.db
      .query("sessionWorkspaces")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(500);
    for (const row of chosen) {
      await ctx.db.delete(row._id);
    }

    const sessions = await ctx.runQuery(components.auth.public.listSessions, {
      userId: user._id,
    });
    if (sessions.length > 0) {
      await ctx.runMutation(components.auth.public.revokeSessions, {
        sessionIds: sessions.map((session) => session.sessionId),
      });
    }
    await ctx.runMutation(components.authEmail.verifiedEmails.deleteUser, {
      userId: user._id,
    });
    await ctx.db.delete(user._id);
    return null;
  },
});

/** Replace each mention of `key` in a comment body with DELETED_NAME. */
export function scrubMentions(comment: Doc<"taskComments">, key: string) {
  if (!comment.mentions.some((mention) => mention.subject === key)) {
    return null;
  }
  const label = `@${DELETED_NAME}`;
  const ordered = [...comment.mentions].sort((a, b) => a.start - b.start);
  let body = "";
  let cursor = 0;
  let shift = 0;
  const mentions = ordered.map((mention) => {
    body += comment.body.slice(cursor, mention.start);
    cursor = mention.start + mention.length;
    if (mention.subject !== key) {
      body += comment.body.slice(mention.start, cursor);
      return { ...mention, start: mention.start + shift };
    }
    body += label;
    const moved = {
      start: mention.start + shift,
      length: label.length,
      subject: mention.subject,
      label: DELETED_NAME,
    };
    shift += label.length - mention.length;
    return moved;
  });
  body += comment.body.slice(cursor);
  return { body, mentions };
}

export const anonymize = internalMutation({
  args: {
    organizationId: v.string(),
    userKey: v.string(),
    phase: v.union(v.literal("tasks"), v.literal("sprintEntries"), v.literal("activity")),
    cursor: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { organizationId, userKey: key } = args;
    const now = Date.now();
    const next = async (phase: "tasks" | "sprintEntries" | "activity", cursor?: string) => {
      await ctx.scheduler.runAfter(0, internal.account.anonymize, {
        organizationId,
        userKey: key,
        phase,
        cursor,
      });
    };

    if (args.phase === "tasks") {
      const page = await ctx.db
        .query("tasks")
        .withIndex("by_organization_and_updated_at", (q) => q.eq("organizationId", organizationId))
        .paginate({ numItems: TASK_BATCH, cursor: args.cursor ?? null });
      for (const task of page.page) {
        if (task.assigneeSubject === key && task.assigneeName !== DELETED_NAME) {
          await ctx.db.patch(task._id, { assigneeName: DELETED_NAME });
        }
        const comments = await ctx.db
          .query("taskComments")
          .withIndex("by_task_and_created", (q) => q.eq("taskId", task._id))
          .take(1000);
        for (const comment of comments) {
          const patch: Partial<Doc<"taskComments">> = {};
          if (comment.authorSubject === key) {
            patch.authorName = DELETED_NAME;
          }
          const scrubbed = scrubMentions(comment, key);
          if (scrubbed) {
            Object.assign(patch, scrubbed);
          }
          if (Object.keys(patch).length > 0) {
            await ctx.db.patch(comment._id, { ...patch, updatedAt: now });
          }
        }
      }
      if (page.isDone) {
        await next("sprintEntries");
      } else {
        await next("tasks", page.continueCursor);
      }
      return null;
    }

    if (args.phase === "sprintEntries") {
      const page = await ctx.db
        .query("sprintTaskEntries")
        .withIndex("by_organization_and_task", (q) => q.eq("organizationId", organizationId))
        .paginate({ numItems: ROW_BATCH, cursor: args.cursor ?? null });
      for (const entry of page.page) {
        const patch: Partial<Doc<"sprintTaskEntries">> = {};
        if (entry.actorUserId === key) {
          patch.actorName = DELETED_NAME;
        }
        if (entry.removedByUserId === key) {
          patch.removedByName = DELETED_NAME;
        }
        if (Object.keys(patch).length > 0) {
          await ctx.db.patch(entry._id, patch);
        }
      }
      if (page.isDone) {
        await next("activity");
      } else {
        await next("sprintEntries", page.continueCursor);
      }
      return null;
    }

    const page = await ctx.db
      .query("organizationActivity")
      .withIndex("by_organization_and_created_at", (q) => q.eq("organizationId", organizationId))
      .paginate({ numItems: ROW_BATCH, cursor: args.cursor ?? null });
    for (const row of page.page) {
      const patch: Partial<Doc<"organizationActivity">> = {};
      if (row.actorUserId === key) {
        patch.actorName = DELETED_NAME;
      }
      if (row.assigneeUserId === key) {
        patch.assigneeName = DELETED_NAME;
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(row._id, patch);
      }
    }
    if (!page.isDone) {
      await next("activity", page.continueCursor);
    }
    return null;
  },
});
