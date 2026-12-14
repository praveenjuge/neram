import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const status = v.union(v.literal("todo"), v.literal("inProgress"), v.literal("done"));

export const activityType = v.union(
  v.literal("task.created"),
  v.literal("task.moved"),
  v.literal("task.assigned"),
  v.literal("task.deleted"),
  v.literal("project.updated"),
  v.literal("member.joined"),
  v.literal("member.left"),
  v.literal("member.removed"),
  v.literal("comment.mentioned"),
  v.literal("comment.replied"),
);

export const mention = v.object({
  start: v.number(),
  length: v.number(),
  subject: v.string(),
  label: v.string(),
});

export const organizationRole = v.union(v.literal("org:admin"), v.literal("org:member"));

export const organizationState = v.union(v.literal("active"), v.literal("deleting"));

export const sprintState = v.union(
  v.literal("current"),
  v.literal("upcoming"),
  v.literal("closed"),
);

export const sprintEntryOrigin = v.union(
  v.literal("planned"),
  v.literal("carried"),
  v.literal("scope_added"),
  v.literal("reopened"),
);

export const organizationActivityType = v.union(
  activityType,
  v.literal("sprint.started"),
  v.literal("sprint.ended"),
  v.literal("sprint.duration_changed"),
  v.literal("sprint.rolled_over"),
  v.literal("sprint.early_closed"),
  v.literal("sprint.cadence_changed"),
);

export const emailCodeKind = v.union(v.literal("email"), v.literal("review"));

export const emailCodeState = v.union(v.literal("pending"), v.literal("used"));

export default defineSchema({
  projects: defineTable({
    organizationId: v.string(),
    name: v.string(),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    archivedAt: v.optional(v.number()),
    taskCount: v.number(),
    todoCount: v.number(),
    inProgressCount: v.number(),
    doneCount: v.number(),
    inbox: v.optional(v.literal(true)),
  })
    .index("by_organization_archived_updated", ["organizationId", "archivedAt", "updatedAt"])
    .index("by_organizationId_and_inbox", ["organizationId", "inbox"]),
  tasks: defineTable({
    organizationId: v.string(),
    projectId: v.id("projects"),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    status,
    assigneeSubject: v.optional(v.string()),
    assigneeName: v.optional(v.string()),
    currentSprintId: v.optional(v.id("sprints")),
    completedAt: v.optional(v.number()),
    position: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_and_updated_at", ["organizationId", "updatedAt"])
    .index("by_organization_and_assigneeSubject_and_updatedAt", [
      "organizationId",
      "assigneeSubject",
      "updatedAt",
    ])
    .index("by_organization_and_current_sprint", ["organizationId", "currentSprintId", "position"])
    .index("by_project_position", ["projectId", "position"]),
  subtasks: defineTable({
    taskId: v.id("tasks"),
    title: v.string(),
    completed: v.boolean(),
    position: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_task_position", ["taskId", "position"]),
  taskComments: defineTable({
    taskId: v.id("tasks"),
    parentCommentId: v.optional(v.id("taskComments")),
    rootCommentId: v.optional(v.id("taskComments")),
    authorSubject: v.string(),
    authorName: v.string(),
    body: v.string(),
    mentions: v.array(mention),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_task_and_parent_and_created", ["taskId", "parentCommentId", "createdAt"])
    .index("by_task_and_created", ["taskId", "createdAt"]),
  taskStats: defineTable({
    taskId: v.id("tasks"),
    projectId: v.id("projects"),
    totalSubtasks: v.number(),
    completedSubtasks: v.number(),
    activeCommentCount: v.number(),
  })
    .index("by_task", ["taskId"])
    .index("by_project_and_task", ["projectId", "taskId"]),
  organizations: defineTable({
    organizationId: v.string(),
    slug: v.string(),
    name: v.string(),
    state: organizationState,
    createdAt: v.number(),
    updatedAt: v.number(),
    deletingAt: v.optional(v.number()),
    deletedAt: v.optional(v.number()),
  })
    .index("by_organization_id", ["organizationId"])
    .index("by_slug", ["slug"]),

  organizationMembers: defineTable({
    organizationId: v.string(),
    membershipId: v.string(),
    userId: v.string(),
    role: organizationRole,
    displayName: v.string(),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_organization_and_user", ["organizationId", "userId"])
    .index("by_membership_id", ["membershipId"])
    .index("by_user", ["userId"]),

  organizationSettings: defineTable({
    organizationId: v.string(),
    sprintDuration: v.union(v.literal(1), v.literal(2), v.literal(4), v.literal("open")),
    nextSprintNumber: v.number(),
    currentSprintId: v.optional(v.id("sprints")),
    rolloverStatus: v.union(v.literal("idle"), v.literal("running")),
    activeRolloverJobId: v.optional(v.id("sprintRolloverJobs")),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_organization", ["organizationId"]),

  sprints: defineTable({
    organizationId: v.string(),
    number: v.number(),
    name: v.optional(v.string()),
    goal: v.optional(v.string()),
    state: sprintState,
    startsAt: v.number(),
    endsAt: v.optional(v.number()),
    closedCutoffAt: v.optional(v.number()),
    closedAt: v.optional(v.number()),
    baselineCount: v.optional(v.number()),
    completedCount: v.optional(v.number()),
    addedCount: v.optional(v.number()),
    removedCount: v.optional(v.number()),
    reopenedCount: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_and_state", ["organizationId", "state"])
    .index("by_state_and_ends_at", ["state", "endsAt"]),

  sprintTaskEntries: defineTable({
    organizationId: v.string(),
    sprintId: v.id("sprints"),
    taskId: v.id("tasks"),
    projectId: v.id("projects"),
    projectNameSnapshot: v.string(),
    taskTitleSnapshot: v.string(),
    origin: sprintEntryOrigin,
    actorUserId: v.string(),
    actorName: v.string(),
    addedAt: v.number(),
    removedAt: v.optional(v.number()),
    removedByUserId: v.optional(v.string()),
    removedByName: v.optional(v.string()),
    removalReason: v.optional(v.string()),
    creditedCompletionAt: v.optional(v.number()),
    priorCompletionSprintId: v.optional(v.id("sprints")),
  })
    .index("by_sprint_and_added_at", ["sprintId", "addedAt"])
    .index("by_sprint_and_removed", ["sprintId", "removedAt"])
    .index("by_sprint_task_and_removed", ["sprintId", "taskId", "removedAt"])
    .index("by_organization_and_task", ["organizationId", "taskId"])
    .index("by_organization_task_and_completion", [
      "organizationId",
      "taskId",
      "creditedCompletionAt",
    ]),

  sprintRolloverJobs: defineTable({
    organizationId: v.string(),
    closingSprintId: v.id("sprints"),
    status: v.union(v.literal("running"), v.literal("completed"), v.literal("failed")),
    phase: v.union(
      v.literal("promote_upcoming"),
      v.literal("close_current"),
      v.literal("finalize"),
    ),
    cursor: v.optional(v.string()),
    cutoffAt: v.number(),
    early: v.boolean(),
    actorUserId: v.optional(v.string()),
    actorName: v.optional(v.string()),
    reason: v.optional(v.string()),
    baselineCount: v.number(),
    completedCount: v.number(),
    addedCount: v.number(),
    removedCount: v.number(),
    reopenedCount: v.number(),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_organization_and_status", ["organizationId", "status"])
    .index("by_status", ["status"]),

  organizationActivity: defineTable({
    organizationId: v.string(),
    actorUserId: v.string(),
    actorName: v.string(),
    recipientUserId: v.optional(v.string()),
    type: organizationActivityType,
    projectId: v.optional(v.id("projects")),
    projectName: v.optional(v.string()),
    sprintId: v.optional(v.id("sprints")),
    sprintNumber: v.optional(v.number()),
    taskTitle: v.optional(v.string()),
    taskId: v.optional(v.id("tasks")),
    commentId: v.optional(v.id("taskComments")),
    commentExcerpt: v.optional(v.string()),
    toStatus: v.optional(status),
    assigneeUserId: v.optional(v.string()),
    assigneeName: v.optional(v.string()),
    detail: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_organization_and_created_at", ["organizationId", "createdAt"]),

  users: defineTable({
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    legacyClerkUserId: v.optional(v.string()),
    lastOrganizationId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_legacy_clerk_user_id", ["legacyClerkUserId"]),

  sessionWorkspaces: defineTable({
    sessionId: v.string(),
    userId: v.id("users"),
    organizationId: v.string(),
    updatedAt: v.number(),
  })
    .index("by_session", ["sessionId"])
    .index("by_user", ["userId"]),

  deviceAuthorizations: defineTable({
    deviceCodeHash: v.string(),
    userCode: v.string(),
    clientName: v.string(),
    returnToApp: v.optional(v.boolean()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("denied")),
    userId: v.optional(v.id("users")),
    organizationId: v.optional(v.string()),
    expiresAt: v.number(),
    lastPolledAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_device_code_hash", ["deviceCodeHash"])
    .index("by_user_code", ["userCode"]),

  emailCodes: defineTable({
    email: v.string(),
    codeHash: v.string(),
    deviceSecretHash: v.optional(v.string()),
    linkCode: v.optional(v.string()),
    kind: v.optional(emailCodeKind),
    state: v.optional(emailCodeState),
    attempts: v.number(),
    expiresAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_device_secret_hash", ["deviceSecretHash"]),

  workspaceInvitations: defineTable({
    organizationId: v.string(),
    email: v.string(),
    role: organizationRole,
    tokenHash: v.string(),
    invitedBy: v.string(),
    status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("revoked")),
    expiresAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_and_status", ["organizationId", "status"])
    .index("by_organization_and_email", ["organizationId", "email"])
    .index("by_token_hash", ["tokenHash"]),

  clerkImports: defineTable({
    clerkUserId: v.string(),
    // Normalized like the email component: trimmed, lowercase, NFC.
    email: v.string(),
    name: v.optional(v.string()),
    clerkCreatedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_email", ["email"]),

  migrationRuns: defineTable({
    name: v.string(),
    dryRun: v.boolean(),
    status: v.union(v.literal("running"), v.literal("done")),
    tables: v.array(v.object({ table: v.string(), changed: v.number(), skipped: v.number() })),
    startedAt: v.number(),
    updatedAt: v.number(),
    finishedAt: v.optional(v.number()),
  }),

  organizationJobs: defineTable({
    organizationId: v.string(),
    kind: v.union(v.literal("member_cleanup"), v.literal("workspace_deletion")),
    status: v.union(v.literal("running"), v.literal("completed"), v.literal("failed")),
    phase: v.string(),
    targetUserId: v.optional(v.string()),
    cursor: v.optional(v.string()),
    confirmationSlug: v.optional(v.string()),
    externalDeletion: v.optional(v.boolean()),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_organization", ["organizationId"])
    .index("by_organization_and_status", ["organizationId", "status"]),
});
