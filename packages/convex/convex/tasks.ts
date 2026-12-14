import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import {
  actor,
  boundedText,
  projectCounts,
  recordActivity,
  requireProjectAccess,
  requireSignedInToWorkspace,
  resolveAssignee,
  statusCountField,
} from "./model";
import type { ProjectCounts } from "./model";
import { accessibleProjects, inboxProjectId } from "./projects";
import { status } from "./schema";
import { applyStatusSprintRules, markTaskEntriesRemoved } from "./sprintModel";
import {
  publicTask,
  publicTaskInProject,
  publicTaskWithProject,
  taskValidator as task,
  taskCounts,
  taskStats,
  taskWithProjectValidator,
  unfinishedSubtasks,
} from "./taskModel";

const MAX_TASKS = 1000;

async function taskResult(ctx: Parameters<typeof taskStats>[0], taskDoc: Doc<"tasks">) {
  return publicTask(taskDoc, taskCounts(await taskStats(ctx, taskDoc._id)));
}

async function projectTaskCounts(
  ctx: Parameters<typeof taskStats>[0],
  projectId: Doc<"projects">["_id"],
) {
  const rows = await ctx.db
    .query("taskStats")
    .withIndex("by_project_and_task", (q) => q.eq("projectId", projectId))
    .take(MAX_TASKS);
  return new Map(rows.map((row) => [row.taskId, taskCounts(row)]));
}

function cleanTitle(title: string) {
  return boundedText(title, 120, "INVALID_TITLE");
}

function cleanDescription(description?: string) {
  if (description === undefined) {
    return undefined;
  }
  const trimmed = description.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > 2000) {
    throw new ConvexError({
      code: "INVALID_DESCRIPTION",
      message: "Use at most 2000 characters.",
    });
  }
  return trimmed;
}

function cleanDueDate(dueDate?: string) {
  if (!dueDate) {
    return undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new ConvexError({
      code: "INVALID_DUE_DATE",
      message: "Use a valid due date.",
    });
  }
  return dueDate;
}

export const list = query({
  args: { projectId: v.id("projects") },
  returns: v.array(task),
  handler: async (ctx, args) => {
    await requireProjectAccess(ctx, args.projectId);
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_project_position", (q) => q.eq("projectId", args.projectId))
      .take(MAX_TASKS);
    const counts = await projectTaskCounts(ctx, args.projectId);
    return tasks.map((taskDoc) => publicTask(taskDoc, counts.get(taskDoc._id) ?? taskCounts(null)));
  },
});

export const get = query({
  args: { taskId: v.id("tasks") },
  returns: v.union(v.null(), task),
  handler: async (ctx, args) => {
    await requireSignedInToWorkspace(ctx);
    const taskDoc = await ctx.db.get(args.taskId);
    if (!taskDoc) {
      return null;
    }
    try {
      await requireProjectAccess(ctx, taskDoc.projectId);
    } catch {
      return null;
    }
    return await taskResult(ctx, taskDoc);
  },
});

export const listAll = query({
  args: {
    assignedToMe: v.optional(v.boolean()),
  },
  returns: v.array(taskWithProjectValidator),
  handler: async (ctx, args) => {
    const { userId, organizationId } = await actor(ctx);
    const onlyMine = args.assignedToMe ?? true;
    const projects = await accessibleProjects(ctx);
    const projectsById = new Map(projects.map(({ project }) => [project._id, project]));
    let results: Array<ReturnType<typeof publicTaskInProject>>;
    if (onlyMine) {
      const mine = await ctx.db
        .query("tasks")
        .withIndex("by_organization_and_assigneeSubject_and_updatedAt", (q) =>
          q.eq("organizationId", organizationId).eq("assigneeSubject", userId),
        )
        .order("desc")
        .take(MAX_TASKS);
      const rows = mine.flatMap((taskDoc) => {
        const project = projectsById.get(taskDoc.projectId);
        return project ? [{ taskDoc, project }] : [];
      });
      results = await Promise.all(
        rows.map(({ taskDoc, project }) => publicTaskWithProject(ctx, taskDoc, project)),
      );
    } else {
      const perProject = await Promise.all(
        projects.map(async ({ project }) => {
          const [tasks, counts] = await Promise.all([
            ctx.db
              .query("tasks")
              .withIndex("by_project_position", (q) => q.eq("projectId", project._id))
              .take(MAX_TASKS),
            projectTaskCounts(ctx, project._id),
          ]);
          return tasks.map((taskDoc) =>
            publicTaskInProject(taskDoc, project, counts.get(taskDoc._id) ?? taskCounts(null)),
          );
        }),
      );
      results = perProject.flat();
    }
    results.sort((a, b) => b.updatedAt - a.updatedAt);
    return results;
  },
});

const assigneeArgs = {
  assigneeSubject: v.optional(v.union(v.string(), v.null())),
  assigneeName: v.optional(v.string()),
};

function acceptLegacyAssigneeArgs<
  T extends { assigneeSubject?: string | null; assigneeName?: string },
>({ assigneeName: _ignoredByServer, ...args }: T) {
  return { ...args, assigneeSubject: args.assigneeSubject === "" ? null : args.assigneeSubject };
}

async function targetProjectId(ctx: MutationCtx, projectId: Id<"projects"> | undefined) {
  return projectId ?? (await inboxProjectId(ctx, (await actor(ctx)).organizationId));
}

export const create = mutation({
  args: {
    projectId: v.optional(v.id("projects")),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    ...assigneeArgs,
  },
  returns: v.id("tasks"),
  handler: async (ctx, rawArgs) => {
    const args = acceptLegacyAssigneeArgs(rawArgs);
    const projectId = await targetProjectId(ctx, args.projectId);
    const { project, actor } = await requireProjectAccess(ctx, projectId);
    const now = Date.now();
    const title = cleanTitle(args.title);
    const assignee = args.assigneeSubject
      ? await resolveAssignee(ctx, project, args.assigneeSubject)
      : null;
    const taskId = await ctx.db.insert("tasks", {
      organizationId: actor.organizationId,
      projectId,
      title,
      description: cleanDescription(args.description),
      dueDate: cleanDueDate(args.dueDate),
      status: "todo",
      assigneeSubject: assignee?.subject,
      assigneeName: assignee?.name,
      position: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(projectId, {
      taskCount: project.taskCount + 1,
      todoCount: project.todoCount + 1,
      updatedAt: now,
    });
    await recordActivity(ctx, {
      project,
      actor,
      type: "task.created",
      taskTitle: title,
    });
    if (assignee) {
      await recordActivity(ctx, {
        project,
        actor,
        type: "task.assigned",
        taskTitle: title,
        assigneeSubject: assignee.subject,
        assigneeName: assignee.name,
      });
    }
    return taskId;
  },
});

export const update = mutation({
  args: {
    taskId: v.id("tasks"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    expectedTitle: v.optional(v.string()),
    expectedDescription: v.optional(v.union(v.string(), v.null())),
    dueDate: v.optional(v.string()),
    ...assigneeArgs,
  },
  returns: v.null(),
  handler: async (ctx, rawArgs) => {
    const args = acceptLegacyAssigneeArgs(rawArgs);
    const current = await ctx.db.get(args.taskId);
    if (!current) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Task not found." });
    }
    const { project, actor } = await requireProjectAccess(ctx, current.projectId);
    const now = Date.now();
    const patch: Partial<Doc<"tasks">> = { updatedAt: now };
    if (args.expectedTitle !== undefined && current.title !== args.expectedTitle) {
      throw new ConvexError({
        code: "EDIT_CONFLICT",
        message: "The task title changed while you were editing.",
        field: "title",
        latestValue: current.title,
      });
    }
    if (
      args.expectedDescription !== undefined &&
      (current.description ?? null) !== args.expectedDescription
    ) {
      throw new ConvexError({
        code: "EDIT_CONFLICT",
        message: "The task description changed while you were editing.",
        field: "description",
        latestValue: current.description ?? null,
      });
    }
    if (args.title !== undefined) {
      patch.title = cleanTitle(args.title);
    }
    if (args.description !== undefined) {
      patch.description = cleanDescription(args.description);
    }
    if (args.dueDate !== undefined) {
      patch.dueDate = cleanDueDate(args.dueDate);
    }

    let newlyAssigned: { subject: string; name: string } | null = null;
    if (args.assigneeSubject === null) {
      patch.assigneeSubject = undefined;
      patch.assigneeName = undefined;
    } else if (args.assigneeSubject !== undefined) {
      const assignee = await resolveAssignee(ctx, project, args.assigneeSubject);
      patch.assigneeSubject = assignee.subject;
      patch.assigneeName = assignee.name;
      if (current.assigneeSubject !== assignee.subject) {
        newlyAssigned = assignee;
      }
    }

    await ctx.db.patch(args.taskId, patch);
    await ctx.db.patch(current.projectId, { updatedAt: now });

    if (newlyAssigned) {
      await recordActivity(ctx, {
        project,
        actor,
        type: "task.assigned",
        taskTitle: patch.title ?? current.title,
        assigneeSubject: newlyAssigned.subject,
        assigneeName: newlyAssigned.name,
      });
    }
    return null;
  },
});

export const move = mutation({
  args: {
    taskId: v.id("tasks"),
    status,
    position: v.optional(v.number()),
    confirmIncompleteSubtasks: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const current = await ctx.db.get(args.taskId);
    if (!current) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Task not found." });
    }
    const { project, actor } = await requireProjectAccess(ctx, current.projectId);
    if (args.status === "done" && current.status !== "done") {
      const counts = taskCounts(await taskStats(ctx, current._id));
      const unfinishedCount = unfinishedSubtasks(counts);
      if (unfinishedCount > 0 && !args.confirmIncompleteSubtasks) {
        throw new ConvexError({
          code: "INCOMPLETE_SUBTASKS",
          message: `${unfinishedCount} subtask${unfinishedCount === 1 ? " is" : "s are"} unfinished.`,
          unfinishedCount,
          totalSubtasks: counts.totalSubtasks,
          completedSubtasks: counts.completedSubtasks,
        });
      }
    }
    const now = Date.now();
    const position = args.position ?? now;
    const sprintPatch = await applyStatusSprintRules(ctx, {
      task: current,
      project,
      actor,
      nextStatus: args.status,
      now,
    });
    await ctx.db.patch(args.taskId, {
      status: args.status,
      position,
      ...sprintPatch,
      updatedAt: now,
    });
    if (current.status !== args.status) {
      const from = statusCountField[current.status];
      const to = statusCountField[args.status];
      const patch: Partial<ProjectCounts> & { updatedAt: number } = {
        updatedAt: now,
      };
      patch[from] = Math.max(0, projectCounts(project)[from] - 1);
      patch[to] = projectCounts(project)[to] + 1;
      await ctx.db.patch(current.projectId, patch);
      await recordActivity(ctx, {
        project,
        actor,
        type: "task.moved",
        taskTitle: current.title,
        toStatus: args.status,
      });
    }
    return null;
  },
});

export const changeProject = mutation({
  args: { taskId: v.id("tasks"), projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const current = await ctx.db.get(args.taskId);
    if (!current) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Task not found." });
    }
    if (current.projectId === args.projectId) {
      return null;
    }

    const { project: source } = await requireProjectAccess(ctx, current.projectId);
    const { project: destination } = await requireProjectAccess(ctx, args.projectId);

    if (source.organizationId !== destination.organizationId || current.currentSprintId) {
      throw new ConvexError({
        code: "INVALID_PROJECT_MOVE",
        message: current.currentSprintId
          ? "Move the task to Backlog before changing projects."
          : "Tasks can't move between workspaces.",
      });
    }

    const now = Date.now();

    let assigneeSubject = current.assigneeSubject;
    let assigneeName = current.assigneeName;
    if (assigneeSubject) {
      try {
        const assignee = await resolveAssignee(ctx, destination, assigneeSubject);
        assigneeSubject = assignee.subject;
        assigneeName = assignee.name;
      } catch {
        assigneeSubject = undefined;
        assigneeName = undefined;
      }
    }

    await ctx.db.patch(args.taskId, {
      projectId: args.projectId,
      organizationId: destination.organizationId,
      position: now,
      assigneeSubject,
      assigneeName,
      updatedAt: now,
    });
    const stats = await taskStats(ctx, current._id);
    if (stats) {
      await ctx.db.patch(stats._id, { projectId: destination._id });
    }

    const field = statusCountField[current.status];
    const fromPatch: Partial<ProjectCounts> & { updatedAt: number } = {
      updatedAt: now,
    };
    fromPatch.taskCount = Math.max(0, source.taskCount - 1);
    fromPatch[field] = Math.max(0, projectCounts(source)[field] - 1);
    await ctx.db.patch(source._id, fromPatch);

    const toPatch: Partial<ProjectCounts> & { updatedAt: number } = {
      updatedAt: now,
    };
    toPatch.taskCount = destination.taskCount + 1;
    toPatch[field] = projectCounts(destination)[field] + 1;
    await ctx.db.patch(destination._id, toPatch);

    return null;
  },
});

export const remove = mutation({
  args: {
    taskId: v.id("tasks"),
    confirmCascade: v.optional(v.boolean()),
  },
  returns: v.object({
    subtaskCount: v.number(),
    commentCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const current = await ctx.db.get(args.taskId);
    if (!current) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Task not found." });
    }
    const { project, actor } = await requireProjectAccess(ctx, current.projectId);
    const counts = taskCounts(await taskStats(ctx, current._id));
    const hasCommentRows = Boolean(
      await ctx.db
        .query("taskComments")
        .withIndex("by_task_and_created", (q) => q.eq("taskId", current._id))
        .first(),
    );
    if ((counts.totalSubtasks > 0 || hasCommentRows) && !args.confirmCascade) {
      throw new ConvexError({
        code: "CASCADE_CONFIRMATION_REQUIRED",
        message: "Confirm deletion of this task and its children.",
        subtaskCount: counts.totalSubtasks,
        commentCount: counts.activeCommentCount,
      });
    }
    const now = Date.now();
    await markTaskEntriesRemoved(ctx, current, actor, "task_deleted");
    await ctx.db.delete(args.taskId);
    await ctx.scheduler.runAfter(0, internal.tasks.purgeTaskData, {
      taskId: args.taskId,
    });
    const field = statusCountField[current.status];
    const patch: Partial<ProjectCounts> & { updatedAt: number } = {
      updatedAt: now,
    };
    patch.taskCount = Math.max(0, project.taskCount - 1);
    patch[field] = Math.max(0, projectCounts(project)[field] - 1);
    await ctx.db.patch(current.projectId, patch);
    await recordActivity(ctx, {
      project,
      actor,
      type: "task.deleted",
      taskTitle: current.title,
    });
    return {
      subtaskCount: counts.totalSubtasks,
      commentCount: counts.activeCommentCount,
    };
  },
});

const PURGE_BATCH = 100;

export const purgeTaskData = internalMutation({
  args: { taskId: v.id("tasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const [subtasks, comments] = await Promise.all([
      ctx.db
        .query("subtasks")
        .withIndex("by_task_position", (q) => q.eq("taskId", args.taskId))
        .take(PURGE_BATCH),
      ctx.db
        .query("taskComments")
        .withIndex("by_task_and_created", (q) => q.eq("taskId", args.taskId))
        .take(PURGE_BATCH),
    ]);
    for (const row of subtasks) {
      await ctx.db.delete(row._id);
    }
    for (const row of comments) {
      await ctx.db.delete(row._id);
    }

    if (subtasks.length === PURGE_BATCH || comments.length === PURGE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.tasks.purgeTaskData, args);
      return null;
    }
    const stats = await taskStats(ctx, args.taskId);
    if (stats) {
      await ctx.db.delete(stats._id);
    }
    return null;
  },
});
