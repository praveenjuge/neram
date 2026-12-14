import { defineSchema, defineTable } from "convex/server"
import { v } from "convex/values"

export const status = v.union(
  v.literal("todo"),
  v.literal("inProgress"),
  v.literal("done")
)

// Kinds of feed entries fanned out to a project's members. Kept here so both
// the schema and the activity helpers share a single source of truth.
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
  v.literal("comment.replied")
)

export const mention = v.object({
  start: v.number(),
  length: v.number(),
  subject: v.string(),
  label: v.string(),
})

export const organizationRole = v.union(
  v.literal("org:admin"),
  v.literal("org:member")
)

export const organizationState = v.union(
  v.literal("active"),
  v.literal("deleting")
)

export const sprintState = v.union(
  v.literal("current"),
  v.literal("upcoming"),
  v.literal("closed")
)

export const sprintEntryOrigin = v.union(
  v.literal("planned"),
  v.literal("carried"),
  v.literal("scope_added"),
  v.literal("reopened")
)

export const organizationActivityType = v.union(
  activityType,
  v.literal("sprint.started"),
  v.literal("sprint.ended"),
  v.literal("sprint.duration_changed"),
  // Legacy activity types remain readable while existing history is retained.
  v.literal("sprint.rolled_over"),
  v.literal("sprint.early_closed"),
  v.literal("sprint.cadence_changed")
)

export default defineSchema({
  projects: defineTable({
    organizationId: v.string(),
    name: v.string(),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    // When set, the project is hidden from active lists until restored.
    archivedAt: v.optional(v.number()),
    // Denormalized task counters, kept in sync by the task mutations.
    taskCount: v.number(),
    todoCount: v.number(),
    inProgressCount: v.number(),
    doneCount: v.number(),
    // The workspace's Inbox: where a task goes when it's added without a
    // project. Made on first use; at most one unarchived Inbox per workspace.
    inbox: v.optional(v.literal(true)),
  })
    .index("by_organization_archived_updated", [
      "organizationId",
      "archivedAt",
      "updatedAt",
    ])
    .index("by_organizationId_and_inbox", ["organizationId", "inbox"]),
  tasks: defineTable({
    organizationId: v.string(),
    projectId: v.id("projects"),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    status,
    // The member the task is assigned to, if any. Subject is the canonical
    // identity key; the denormalized name is shown on cards without a lookup.
    assigneeSubject: v.optional(v.string()),
    assigneeName: v.optional(v.string()),
    // A task can belong to the one active Sprint, or to the Backlog when unset.
    // Closed Sprint truth lives in sprintTaskEntries and is never rewritten.
    currentSprintId: v.optional(v.id("sprints")),
    completedAt: v.optional(v.number()),
    // Fractional sort key for ordering within a column. New tasks append at the
    // end; drag-to-reorder writes a value between its neighbors.
    position: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_and_updated_at", ["organizationId", "updatedAt"])
    // My tasks: one person's tasks in a workspace, most recently updated first.
    .index("by_organization_and_assigneeSubject_and_updatedAt", [
      "organizationId",
      "assigneeSubject",
      "updatedAt",
    ])
    .index("by_organization_and_current_sprint", [
      "organizationId",
      "currentSprintId",
      "position",
    ])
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
    .index("by_task_and_parent_and_created", [
      "taskId",
      "parentCommentId",
      "createdAt",
    ])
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

  // Workspace membership, checked on every call, so a removed member loses
  // access at once.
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
    // Canonical duration for newly started Sprints. "open" has no end date.
    sprintDuration: v.union(
      v.literal(1),
      v.literal(2),
      v.literal(4),
      v.literal("open")
    ),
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
    // Optional display name. Falls back to "Sprint {number}" when unset so
    // existing rows and auto-created Sprints still read sensibly.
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

  // Rows are never deleted or reassigned to another Sprint. Lifecycle fields
  // are filled as work is removed, credited, or carried so closed history stays
  // immutable even when the live task later changes or is deleted.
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
    // Unset when the active Sprint ends with nothing scheduled after it: the
    // Sprint simply closes and the workspace has no active Sprint.
    status: v.union(
      v.literal("running"),
      v.literal("completed"),
      v.literal("failed")
    ),
    phase: v.union(
      v.literal("promote_upcoming"),
      v.literal("close_current"),
      v.literal("finalize")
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

  // App users of Convex Auth. A user imported from Clerk, Neram's former auth
  // provider, keeps its old user id in `legacyClerkUserId`, and that id stays
  // the user's key everywhere Neram stores one (members, assignees, comments,
  // activity), so no stored data has to be rewritten. New users are keyed by
  // their document id.
  users: defineTable({
    // No longer used: Neram shows people by email. Kept so older documents
    // still validate; `migrations:namesToEmails` clears it.
    name: v.optional(v.string()),
    // A copy of the primary verified address of the email component.
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    legacyClerkUserId: v.optional(v.string()),
    // The workspace a new session opens in: the one the user last chose.
    lastOrganizationId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_legacy_clerk_user_id", ["legacyClerkUserId"]),

  // The workspace each session works in: an access token names only its
  // session.
  sessionWorkspaces: defineTable({
    sessionId: v.string(),
    userId: v.id("users"),
    organizationId: v.string(),
    updatedAt: v.number(),
  })
    .index("by_session", ["sessionId"])
    .index("by_user", ["userId"]),

  // Sign-ins started by the CLI with a device code. The CLI holds the device
  // code (stored only as a hash); a signed-in person approves the short user
  // code in the browser and picks the workspace the new session opens in.
  deviceAuthorizations: defineTable({
    deviceCodeHash: v.string(),
    userCode: v.string(),
    clientName: v.string(),
    /** The Neram app: after approval the page opens neram://auth. */
    returnToApp: v.optional(v.boolean()),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("denied")
    ),
    userId: v.optional(v.id("users")),
    organizationId: v.optional(v.string()),
    expiresAt: v.number(),
    lastPolledAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_device_code_hash", ["deviceCodeHash"])
    .index("by_user_code", ["userCode"]),

  // 6-digit sign-in codes (see emailCode.ts). The code and the device's
  // secret are stored only as hashes; `linkCode` is the Convex Auth link the
  // code stands for, absent for the App Review demo account.
  emailCodes: defineTable({
    email: v.string(),
    codeHash: v.string(),
    deviceSecretHash: v.optional(v.string()),
    linkCode: v.optional(v.string()),
    attempts: v.number(),
    expiresAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_device_secret_hash", ["deviceSecretHash"]),

  // Email invitations to a workspace. Only a hash of the emailed token is
  // stored, and accepting needs a verified address equal to `email`.
  workspaceInvitations: defineTable({
    organizationId: v.string(),
    email: v.string(),
    role: organizationRole,
    tokenHash: v.string(),
    invitedBy: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("accepted"),
      v.literal("revoked")
    ),
    expiresAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization_and_status", ["organizationId", "status"])
    .index("by_organization_and_email", ["organizationId", "email"])
    .index("by_token_hash", ["tokenHash"]),

  // Users imported from Clerk, waiting for their first sign-in since the move.
  // Signing in with a verified address equal to `email` links the user to
  // `clerkUserId`, which stays their key; the row is then deleted.
  clerkImports: defineTable({
    clerkUserId: v.string(),
    // Normalized like the email component: trimmed, lowercase, NFC.
    email: v.string(),
    name: v.optional(v.string()),
    clerkCreatedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }).index("by_email", ["email"]),

  organizationJobs: defineTable({
    organizationId: v.string(),
    kind: v.union(v.literal("member_cleanup"), v.literal("workspace_deletion")),
    status: v.union(
      v.literal("running"),
      v.literal("completed"),
      v.literal("failed")
    ),
    phase: v.string(),
    targetUserId: v.optional(v.string()),
    cursor: v.optional(v.string()),
    confirmationSlug: v.optional(v.string()),
    // Set on deletions Clerk started, before Clerk was removed.
    externalDeletion: v.optional(v.boolean()),
    error: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    completedAt: v.optional(v.number()),
  })
    .index("by_organization", ["organizationId"])
    .index("by_organization_and_status", ["organizationId", "status"]),
})
