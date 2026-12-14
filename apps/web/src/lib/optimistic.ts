import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionReturnType } from "convex/server";

import { api } from "@neram/convex/api";
import type { Id } from "@neram/convex/data-model";

import { idFromString } from "@/lib/ids";

type ProjectSummary = FunctionReturnType<typeof api.projects.list>[number];
type ProjectName = FunctionReturnType<typeof api.projects.names>[number];
type TaskItem = FunctionReturnType<typeof api.tasks.list>[number];
type TaskWithProject = FunctionReturnType<typeof api.tasks.listAll>[number];
type Status = TaskItem["status"];

type CountDeltas = Partial<
  Record<"taskCount" | "todoCount" | "inProgressCount" | "doneCount", number>
>;

const statusCountKey: Record<Status, "todoCount" | "inProgressCount" | "doneCount"> = {
  todo: "todoCount",
  inProgress: "inProgressCount",
  done: "doneCount",
};

/** Args the Tasks page and callers may use for `tasks.listAll`. */
const LIST_ALL_ARG_VARIANTS: Array<{ assignedToMe?: boolean }> = [
  { assignedToMe: true },
  { assignedToMe: false },
  {},
];

/**
 * Apply a transform to a task in every cached `tasks.listAll` variant. Return
 * `null` from `update` to remove the task from that list.
 */
function patchListAllTasks(
  store: OptimisticLocalStore,
  taskId: Id<"tasks">,
  update: (task: TaskWithProject) => TaskWithProject | null,
) {
  for (const args of LIST_ALL_ARG_VARIANTS) {
    const tasks = store.getQuery(api.tasks.listAll, args);
    if (!tasks) {
      continue;
    }
    let changed = false;
    const next: Array<TaskWithProject> = [];
    for (const task of tasks) {
      if (task._id !== taskId) {
        next.push(task);
        continue;
      }
      changed = true;
      const updated = update(task);
      if (updated) {
        next.push(updated);
      }
    }
    if (changed) {
      store.setQuery(api.tasks.listAll, args, next);
    }
  }
}

function applyCounts(summary: ProjectSummary, deltas: CountDeltas): ProjectSummary {
  return {
    ...summary,
    taskCount: Math.max(0, summary.taskCount + (deltas.taskCount ?? 0)),
    todoCount: Math.max(0, summary.todoCount + (deltas.todoCount ?? 0)),
    inProgressCount: Math.max(0, summary.inProgressCount + (deltas.inProgressCount ?? 0)),
    doneCount: Math.max(0, summary.doneCount + (deltas.doneCount ?? 0)),
  };
}

/** Apply a transform to a project's summary in both the list and single-project caches. */
function patchProjectSummaries(
  store: OptimisticLocalStore,
  projectId: Id<"projects">,
  update: (summary: ProjectSummary) => ProjectSummary,
) {
  const single = store.getQuery(api.projects.get, { projectId });
  if (single) {
    store.setQuery(api.projects.get, { projectId }, update(single));
  }

  const list = store.getQuery(api.projects.list, {});
  if (list) {
    store.setQuery(
      api.projects.list,
      {},
      list.map((project) => (project._id === projectId ? update(project) : project)),
    );
  }
}

/**
 * Mirror the server's ordering for `projects.list`: most recently updated
 * first.
 */
function byUpdatedAt(a: ProjectSummary, b: ProjectSummary): number {
  return b.updatedAt - a.updatedAt;
}

/**
 * Mirror the server: stamp a project's summary `updatedAt` to `now` (in both
 * the list and single-project caches) and resort the dashboard list so the
 * touched project moves to the top instantly, matching `projects.list`'s
 * updated-at ordering. Call this wherever the corresponding server mutation
 * patches the project's `updatedAt`.
 */
function bumpProjectUpdatedAt(store: OptimisticLocalStore, projectId: Id<"projects">, now: number) {
  patchProjectSummaries(store, projectId, (summary) => ({
    ...summary,
    updatedAt: now,
  }));
  const list = store.getQuery(api.projects.list, {});
  if (list) {
    store.setQuery(api.projects.list, {}, [...list].sort(byUpdatedAt));
  }
}

/** Optimistically move/reorder a task and shift the project's counters. */
export function moveTaskOptimistic(projectId: Id<"projects">) {
  return (
    store: OptimisticLocalStore,
    args: { taskId: Id<"tasks">; status: Status; position?: number },
  ) => {
    const tasks = store.getQuery(api.tasks.list, { projectId });
    let from: Status | undefined;
    const position = args.position ?? Date.now();
    if (tasks) {
      const next = tasks.map((task) => {
        if (task._id === args.taskId) {
          from = task.status;
          return { ...task, status: args.status, position };
        }
        return task;
      });
      // Keep the cached list ordered by position so the board renders the new
      // order immediately, before the server confirms.
      next.sort((a, b) => a.position - b.position);
      store.setQuery(api.tasks.list, { projectId }, next);
    }

    // Keep the cross-project Tasks board in sync when it's cached.
    patchListAllTasks(store, args.taskId, (task) => {
      if (!from) {
        from = task.status;
      }
      return {
        ...task,
        status: args.status,
        position,
        updatedAt: Date.now(),
      };
    });

    if (from && from !== args.status) {
      const deltas: CountDeltas = {};
      deltas[statusCountKey[from]] = -1;
      deltas[statusCountKey[args.status]] = (deltas[statusCountKey[args.status]] ?? 0) + 1;
      patchProjectSummaries(store, projectId, (summary) => applyCounts(summary, deltas));
      // The server bumps the project's updatedAt on a status change (a pure
      // within-column reorder does not), so mirror that and resort.
      bumpProjectUpdatedAt(store, projectId, Date.now());
    }
  };
}

/** Optimistically add a new Todo task to the board and bump the project's counters. */
export function createTaskOptimistic(projectId: Id<"projects">) {
  return (
    store: OptimisticLocalStore,
    args: {
      projectId?: Id<"projects">;
      title: string;
      description?: string;
      dueDate?: string;
      assigneeSubject?: string;
      assigneeName?: string;
    },
  ) => {
    const tasks = store.getQuery(api.tasks.list, { projectId });
    if (tasks) {
      const now = Date.now();
      const temp: TaskItem = {
        _id: idFromString<"tasks">(crypto.randomUUID()),
        _creationTime: now,
        projectId,
        title: args.title,
        description: args.description,
        dueDate: args.dueDate,
        status: "todo",
        assigneeSubject: args.assigneeSubject,
        assigneeName: args.assigneeName,
        currentSprintId: undefined,
        completedAt: undefined,
        position: now,
        createdAt: now,
        updatedAt: now,
        totalSubtasks: 0,
        completedSubtasks: 0,
        activeCommentCount: 0,
      };
      store.setQuery(api.tasks.list, { projectId }, [...tasks, temp]);
    }
    patchProjectSummaries(store, projectId, (summary) =>
      applyCounts(summary, { taskCount: 1, todoCount: 1 }),
    );
    // The server bumps the project's updatedAt on task create; mirror it.
    bumpProjectUpdatedAt(store, projectId, Date.now());
  };
}

/** Optimistically prepend a new project to the dashboard list. */
export function createProjectOptimistic(
  store: OptimisticLocalStore,
  args: { name: string; icon?: string; color?: string },
) {
  const list = store.getQuery(api.projects.list, {});
  if (!list) {
    return;
  }
  const now = Date.now();
  const temp: ProjectSummary = {
    _id: idFromString<"projects">(crypto.randomUUID()),
    _creationTime: now,
    name: args.name,
    icon: args.icon,
    color: args.color,
    createdAt: now,
    updatedAt: now,
    taskCount: 0,
    todoCount: 0,
    inProgressCount: 0,
    doneCount: 0,
    role: store.getQuery(api.organizations.current, {})?.membership.role ?? "org:member",
  };
  store.setQuery(api.projects.list, {}, [temp, ...list]);
}

/** Optimistically apply name/icon/color edits to a project. */
export function updateProjectOptimistic(
  store: OptimisticLocalStore,
  args: {
    projectId: Id<"projects">;
    name?: string;
    icon?: string;
    color?: string;
  },
) {
  const now = Date.now();
  patchProjectSummaries(store, args.projectId, (summary) => ({
    ...summary,
    name: args.name ?? summary.name,
    icon: args.icon ?? summary.icon,
    color: args.color ?? summary.color,
    updatedAt: now,
  }));
  // The server bumps updatedAt on a project edit, so resort the dashboard list.
  const list = store.getQuery(api.projects.list, {});
  if (list) {
    store.setQuery(api.projects.list, {}, [...list].sort(byUpdatedAt));
  }
}

/**
 * Remove a project from every cached page of the paginated `listArchived`
 * query, returning its summary if it was found. `usePaginatedQuery` stores each
 * loaded page as a separate query keyed by its `paginationOpts`, so we sweep
 * them all via `getAllQueries` rather than a single fixed-args read.
 */
function removeFromArchivedPages(
  store: OptimisticLocalStore,
  projectId: Id<"projects">,
): ProjectSummary | undefined {
  let removed: ProjectSummary | undefined;
  for (const { args, value } of store.getAllQueries(api.projects.listArchived)) {
    if (!value) {
      continue;
    }
    const found = value.page.find((project) => project._id === projectId);
    if (found) {
      removed = found;
    }
    if (!found) {
      continue;
    }
    store.setQuery(api.projects.listArchived, args, {
      ...value,
      page: value.page.filter((project) => project._id !== projectId),
    });
  }
  return removed;
}

/**
 * Optimistically remove a project from the dashboard and every archived page,
 * and clear its board cache. Deletion happens from the Archived page, so the
 * archived list is the one the user is looking at when it fires.
 */
export function removeProjectOptimistic(
  store: OptimisticLocalStore,
  args: { projectId: Id<"projects"> },
) {
  const list = store.getQuery(api.projects.list, {});
  if (list) {
    store.setQuery(
      api.projects.list,
      {},
      list.filter((project) => project._id !== args.projectId),
    );
  }
  removeFromArchivedPages(store, args.projectId);
  const single = store.getQuery(api.projects.get, { projectId: args.projectId });
  if (single) {
    store.setQuery(api.projects.get, { projectId: args.projectId }, null);
  }
}

/**
 * Optimistically archive a project: drop it from the active dashboard list and
 * the sidebar's separate `names` cache so it disappears instantly. The archived
 * list is a paginated, server-reactive query the user isn't on when archiving
 * (there's no archive action there), so it refreshes on its own.
 */
export function archiveProjectOptimistic(
  store: OptimisticLocalStore,
  args: { projectId: Id<"projects"> },
) {
  const list = store.getQuery(api.projects.list, {});
  if (list) {
    store.setQuery(
      api.projects.list,
      {},
      list.filter((project) => project._id !== args.projectId),
    );
  }
  // The sidebar reads a separate `names` cache; drop the project there too so
  // it doesn't linger in the sidebar until the server refetch lands.
  const names = store.getQuery(api.projects.names, {});
  if (names) {
    store.setQuery(
      api.projects.names,
      {},
      names.filter((project) => project._id !== args.projectId),
    );
  }
}

/**
 * Optimistically unarchive a project: drop it from the archived pages and add it
 * back to the active dashboard list (resorted to mirror the server's
 * most-recently-updated ordering) and the sidebar's `names` cache, so it moves
 * back instantly from the Archived page the user is on.
 */
export function unarchiveProjectOptimistic(
  store: OptimisticLocalStore,
  args: { projectId: Id<"projects"> },
) {
  const moved = removeFromArchivedPages(store, args.projectId);
  const list = store.getQuery(api.projects.list, {});
  if (list && moved) {
    store.setQuery(api.projects.list, {}, [moved, ...list].sort(byUpdatedAt));
  }
  // Restore the project to the sidebar's separate `names` cache as well, rebuilt
  // from the summary (openCount = todo + in-progress), so it reappears instantly.
  const names = store.getQuery(api.projects.names, {});
  if (names && moved && !names.some((p) => p._id === moved._id)) {
    const entry: ProjectName = {
      _id: moved._id,
      name: moved.name,
      icon: moved.icon,
      color: moved.color,
      role: moved.role,
      openCount: moved.todoCount + moved.inProgressCount,
    };
    store.setQuery(api.projects.names, {}, [entry, ...names]);
  }
}

type SprintTask = NonNullable<FunctionReturnType<typeof api.sprints.current>>["tasks"][number];
type Subtask = FunctionReturnType<typeof api.subtasks.list>[number];
type CommentRow = FunctionReturnType<typeof api.taskComments.list>["page"][number];

type TaskFields = Partial<
  Pick<
    TaskItem,
    | "title"
    | "description"
    | "dueDate"
    | "status"
    | "position"
    | "assigneeSubject"
    | "assigneeName"
    | "totalSubtasks"
    | "completedSubtasks"
    | "activeCommentCount"
    | "updatedAt"
  >
>;

/**
 * Apply a change to one task wherever it is cached: the task dialog, every
 * cached board, the Tasks page and the current Sprint.
 */
function patchTaskEverywhere(
  store: OptimisticLocalStore,
  taskId: Id<"tasks">,
  update: (task: TaskFields) => TaskFields,
) {
  const apply = <T extends TaskFields>(task: T): T => ({
    ...task,
    ...update(task),
  });
  const single = store.getQuery(api.tasks.get, { taskId });
  if (single) {
    store.setQuery(api.tasks.get, { taskId }, apply(single));
  }
  for (const { args, value } of store.getAllQueries(api.tasks.list)) {
    if (!value?.some((task) => task._id === taskId)) {
      continue;
    }
    store.setQuery(
      api.tasks.list,
      args,
      value.map((task) => (task._id === taskId ? apply(task) : task)),
    );
  }
  patchListAllTasks(store, taskId, apply);
  const sprint = store.getQuery(api.sprints.current, {});
  if (sprint?.tasks.some((task) => task._id === taskId)) {
    store.setQuery(
      api.sprints.current,
      {},
      {
        ...sprint,
        tasks: sprint.tasks.map((task: SprintTask) => (task._id === taskId ? apply(task) : task)),
      },
    );
  }
}

/** Where a cached task lives, so its board can be updated too. */
function cachedProjectOf(
  store: OptimisticLocalStore,
  taskId: Id<"tasks">,
): Id<"projects"> | undefined {
  const single = store.getQuery(api.tasks.get, { taskId });
  if (single) {
    return single.projectId;
  }
  for (const { value } of store.getAllQueries(api.tasks.list)) {
    const task = value?.find((t) => t._id === taskId);
    if (task) {
      return task.projectId;
    }
  }
  for (const args of LIST_ALL_ARG_VARIANTS) {
    const task = store.getQuery(api.tasks.listAll, args)?.find((t) => t._id === taskId);
    if (task) {
      return task.projectId;
    }
  }
  return store.getQuery(api.sprints.current, {})?.tasks.find((t: SprintTask) => t._id === taskId)
    ?.projectId;
}

/** Title, description, due date and assignee edits show at once. */
export function updateTaskOptimistic(
  store: OptimisticLocalStore,
  args: {
    taskId: Id<"tasks">;
    title?: string;
    description?: string;
    dueDate?: string;
    assigneeSubject?: string;
    assigneeName?: string;
  },
) {
  patchTaskEverywhere(store, args.taskId, () => {
    const fields: TaskFields = { updatedAt: Date.now() };
    if (args.title !== undefined) {
      fields.title = args.title.trim();
    }
    if (args.description !== undefined) {
      fields.description = args.description.trim() || undefined;
    }
    if (args.dueDate !== undefined) {
      fields.dueDate = args.dueDate || undefined;
    }
    if (args.assigneeSubject !== undefined) {
      fields.assigneeSubject = args.assigneeSubject || undefined;
      fields.assigneeName = args.assigneeSubject ? args.assigneeName : undefined;
    }
    return fields;
  });
}

/** A status change from anywhere: dialog, board, Tasks page or Sprint. */
export function moveTaskAnywhereOptimistic(
  store: OptimisticLocalStore,
  args: { taskId: Id<"tasks">; status: Status; position?: number },
) {
  const projectId = cachedProjectOf(store, args.taskId);
  if (projectId) {
    moveTaskOptimistic(projectId)(store, args);
  }
  const single = store.getQuery(api.tasks.get, { taskId: args.taskId });
  const sprint = store.getQuery(api.sprints.current, {});
  const position = args.position ?? Date.now();
  if (single) {
    store.setQuery(
      api.tasks.get,
      { taskId: args.taskId },
      { ...single, status: args.status, position },
    );
  }
  if (sprint?.tasks.some((task: SprintTask) => task._id === args.taskId)) {
    store.setQuery(
      api.sprints.current,
      {},
      {
        ...sprint,
        tasks: sprint.tasks
          .map((task: SprintTask) =>
            task._id === args.taskId ? { ...task, status: args.status, position } : task,
          )
          .sort((a: SprintTask, b: SprintTask) => a.position - b.position),
      },
    );
  }
}

/** Deleting a task takes it off every cached list right away. */
export function removeTaskOptimistic(store: OptimisticLocalStore, args: { taskId: Id<"tasks"> }) {
  for (const { args: listArgs, value } of store.getAllQueries(api.tasks.list)) {
    if (!value?.some((task) => task._id === args.taskId)) {
      continue;
    }
    store.setQuery(
      api.tasks.list,
      listArgs,
      value.filter((task) => task._id !== args.taskId),
    );
  }
  patchListAllTasks(store, args.taskId, () => null);
  const sprint = store.getQuery(api.sprints.current, {});
  if (sprint?.tasks.some((task: SprintTask) => task._id === args.taskId)) {
    store.setQuery(
      api.sprints.current,
      {},
      {
        ...sprint,
        tasks: sprint.tasks.filter((task: SprintTask) => task._id !== args.taskId),
      },
    );
  }
}

function patchSubtasks(
  store: OptimisticLocalStore,
  taskId: Id<"tasks"> | undefined,
  update: (rows: Array<Subtask>, hideCompleted: boolean) => Array<Subtask>,
) {
  for (const { args, value } of store.getAllQueries(api.subtasks.list)) {
    if (!value || (taskId && args.taskId !== taskId)) {
      continue;
    }
    store.setQuery(api.subtasks.list, args, update(value, args.hideCompleted ?? false));
  }
}

function taskOfSubtask(store: OptimisticLocalStore, subtaskId: Id<"subtasks">) {
  for (const { value } of store.getAllQueries(api.subtasks.list)) {
    const row = value?.find((r) => r._id === subtaskId);
    if (row) {
      return row;
    }
  }
  return undefined;
}

export function createSubtaskOptimistic(
  store: OptimisticLocalStore,
  args: { taskId: Id<"tasks">; title: string },
) {
  const now = Date.now();
  const row: Subtask = {
    _id: idFromString<"subtasks">(`optimistic-${now}`),
    _creationTime: now,
    taskId: args.taskId,
    title: args.title.trim(),
    completed: false,
    position: now,
    createdAt: now,
    updatedAt: now,
  };
  patchSubtasks(store, args.taskId, (rows) => [...rows, row]);
  patchTaskEverywhere(store, args.taskId, (task) => ({
    totalSubtasks: (task.totalSubtasks ?? 0) + 1,
  }));
}

export function setSubtaskCompletedOptimistic(
  store: OptimisticLocalStore,
  args: { subtaskId: Id<"subtasks">; completed: boolean },
) {
  const row = taskOfSubtask(store, args.subtaskId);
  if (!row || row.completed === args.completed) {
    return;
  }
  patchSubtasks(store, row.taskId, (rows, hideCompleted) =>
    rows.flatMap((r) =>
      r._id !== args.subtaskId
        ? [r]
        : hideCompleted && args.completed
          ? []
          : [{ ...r, completed: args.completed }],
    ),
  );
  patchTaskEverywhere(store, row.taskId, (task) => ({
    completedSubtasks: Math.max(0, (task.completedSubtasks ?? 0) + (args.completed ? 1 : -1)),
  }));
}

export function renameSubtaskOptimistic(
  store: OptimisticLocalStore,
  args: { subtaskId: Id<"subtasks">; title: string },
) {
  patchSubtasks(store, undefined, (rows) =>
    rows.map((r) => (r._id === args.subtaskId ? { ...r, title: args.title.trim() } : r)),
  );
}

export function removeSubtaskOptimistic(
  store: OptimisticLocalStore,
  args: { subtaskId: Id<"subtasks"> },
) {
  const row = taskOfSubtask(store, args.subtaskId);
  if (!row) {
    return;
  }
  patchSubtasks(store, row.taskId, (rows) => rows.filter((r) => r._id !== args.subtaskId));
  patchTaskEverywhere(store, row.taskId, (task) => ({
    totalSubtasks: Math.max(0, (task.totalSubtasks ?? 0) - 1),
    completedSubtasks: Math.max(0, (task.completedSubtasks ?? 0) - (row.completed ? 1 : 0)),
  }));
}

type CommentAuthor = { subject: string; name: string };

/** A new comment or reply appears at the end of its thread at once. */
export function addCommentOptimistic(
  author: CommentAuthor | undefined,
  taskId: Id<"tasks">,
  parent?: { _id: Id<"taskComments">; rootCommentId?: Id<"taskComments"> },
) {
  return (
    store: OptimisticLocalStore,
    args: { body: string; mentions: CommentRow["mentions"] },
  ) => {
    if (!author) {
      return;
    }
    const now = Date.now();
    const comment: CommentRow = {
      _id: idFromString<"taskComments">(`optimistic-${now}`),
      _creationTime: now,
      taskId,
      parentCommentId: parent?._id,
      rootCommentId: parent ? (parent.rootCommentId ?? parent._id) : undefined,
      authorSubject: author.subject,
      authorName: author.name,
      body: args.body,
      mentions: args.mentions,
      createdAt: now,
      updatedAt: now,
    };
    // Append to the thread's last page, if it's loaded; otherwise the
    // comment shows up when that page loads.
    for (const { args: pageArgs, value } of store.getAllQueries(api.taskComments.list)) {
      if (
        !value?.isDone ||
        pageArgs.taskId !== taskId ||
        pageArgs.parentCommentId !== parent?._id
      ) {
        continue;
      }
      store.setQuery(api.taskComments.list, pageArgs, {
        ...value,
        page: [...value.page, comment],
      });
    }
    patchTaskEverywhere(store, taskId, (task) => ({
      activeCommentCount: (task.activeCommentCount ?? 0) + 1,
    }));
  };
}

function patchComment(
  store: OptimisticLocalStore,
  comment: Pick<CommentRow, "_id" | "taskId" | "parentCommentId">,
  update: (row: CommentRow) => CommentRow,
) {
  for (const { args, value } of store.getAllQueries(api.taskComments.list)) {
    if (!value?.page.some((row) => row._id === comment._id)) {
      continue;
    }
    store.setQuery(api.taskComments.list, args, {
      ...value,
      page: value.page.map((row) => (row._id === comment._id ? update(row) : row)),
    });
  }
}

export function editCommentOptimistic(
  comment: Pick<CommentRow, "_id" | "taskId" | "parentCommentId">,
) {
  return (store: OptimisticLocalStore, args: { body: string; mentions: CommentRow["mentions"] }) =>
    patchComment(store, comment, (row) => ({
      ...row,
      body: args.body,
      mentions: args.mentions,
      updatedAt: Date.now(),
    }));
}

export function removeCommentOptimistic(
  comment: Pick<CommentRow, "_id" | "taskId" | "parentCommentId">,
) {
  return (store: OptimisticLocalStore) => {
    patchComment(store, comment, (row) => ({
      ...row,
      deletedAt: Date.now(),
    }));
    patchTaskEverywhere(store, comment.taskId, (task) => ({
      activeCommentCount: Math.max(0, (task.activeCommentCount ?? 0) - 1),
    }));
  };
}
