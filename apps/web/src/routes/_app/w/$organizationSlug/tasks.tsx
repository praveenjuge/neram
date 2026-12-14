import { useQuery } from "@/lib/query";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";

import { api } from "@neram/convex/api";
import { boardOrder } from "@/components/project-board/board-shared";
import type { Id } from "@neram/convex/data-model";
import { positionFor } from "@/components/project-board/board-shared";
import type { Status } from "@/components/project-board/board-shared";
import { KanbanBoard } from "@/components/project-board/kanban-board";
import { incompleteSubtasksToast } from "@/components/project-board/incomplete-subtasks-toast";
import { AddTaskButton } from "@/components/project-board/new-task-dialog";
import { TaskDialog } from "@/components/project-board/task-dialog";
import { Button } from "@/components/ui/button";
import { BoardSkeleton } from "@/components/route-skeleton";
import { dueDateFromToday, parseDueDate, toDueDate } from "@/lib/dates";
import { TaskItem } from "@/components/task-item";
import { dataFromError, messageFromError } from "@/lib/errors";
import { moveTaskOptimistic } from "@/lib/optimistic";
import { cn } from "@/lib/utils";
import { formatDueFilters, parseDueFilters, validateTasksBoardSearch } from "@/lib/task-search";
import type { AssigneeView, DueFilter } from "@/lib/task-search";

export const Route = createFileRoute("/_app/w/$organizationSlug/tasks")({
  validateSearch: validateTasksBoardSearch,
  head: () => ({ meta: [{ title: "Tasks — Neram" }] }),
  component: TasksPage,
});

type Task = FunctionReturnType<typeof api.tasks.listAll>[number];

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function isOverdue(task: Task, today: Date) {
  if (task.status === "done" || !task.dueDate) {
    return false;
  }
  const due = parseDueDate(task.dueDate);
  if (!due) {
    return false;
  }
  return due < today;
}

function isDueSoon(task: Task, today: Date) {
  if (task.status === "done" || !task.dueDate) {
    return false;
  }
  const due = parseDueDate(task.dueDate);
  if (!due) {
    return false;
  }
  const soonEnd = addDays(today, 7);
  return due >= today && due <= soonEnd;
}

function matchesDueFilters(task: Task, dueFilters: Set<DueFilter>, today: Date) {
  if (dueFilters.size === 0) {
    return true;
  }
  if (dueFilters.has("overdue") && isOverdue(task, today)) {
    return true;
  }
  if (dueFilters.has("dueSoon") && isDueSoon(task, today)) {
    return true;
  }
  if (dueFilters.has("noDueDate") && !task.dueDate) {
    return true;
  }
  return false;
}

const assigneeViews: Array<{ value: AssigneeView; label: string }> = [
  { value: "all", label: "All" },
  { value: "mine", label: "Assigned to me" },
  { value: "unassigned", label: "Unassigned" },
];

// Quiet chips: the active one is plain foreground on muted, never the accent.
const chipClass = "h-7 rounded-full px-2.5 text-xs transition select-none";
const chipActive = "bg-muted font-medium text-foreground";
const chipIdle = "text-muted-foreground hover:bg-muted/60 hover:text-foreground";

function FilterChip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(chipClass, active ? chipActive : chipIdle)}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function TasksPage() {
  const router = useRouter();
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const urlTaskId = search.task ?? null;
  const assigneeView: AssigneeView = search.view ?? "all";
  const dueFilters = useMemo(() => parseDueFilters(search.due), [search.due]);
  const groupByDue = search.group === "due";

  // Drive the dialog from local state so it opens instantly on click. The URL
  // mirrors it for deep links and the back button, and state reconciles from
  // the URL on back/forward (same approach as the project board).
  const [openTaskId, setOpenTaskId] = useState<Id<"tasks"> | null>(urlTaskId);
  const [syncedTaskId, setSyncedTaskId] = useState<Id<"tasks"> | null>(urlTaskId);
  if (urlTaskId !== syncedTaskId) {
    setSyncedTaskId(urlTaskId);
    setOpenTaskId(urlTaskId);
  }

  function openTask(taskId: Id<"tasks">) {
    // Switching tasks inside an open panel (J/K, arrows) replaces the entry,
    // so closing the panel goes straight back instead of through every task.
    const switching = openTaskId !== null;
    setOpenTaskId(taskId);
    void navigate({
      search: (prev) => ({ ...prev, task: taskId, comment: undefined }),
      state: (prev) => (switching ? prev : { ...prev, taskModal: true }),
      replace: switching,
      resetScroll: false,
    });
  }

  function closeTask() {
    setOpenTaskId(null);
    if (router.state.location.state.taskModal) {
      router.history.back();
      return;
    }
    void navigate({
      search: (prev) => ({ ...prev, task: undefined, comment: undefined }),
      replace: true,
      resetScroll: false,
    });
  }

  // Which assignee slice is on the board; "all" is the default view. "Mine"
  // is served by the server, "Unassigned" and "All" load every task across
  // accessible projects and filter client-side.
  function setFilters(next: { view?: AssigneeView; due?: Set<DueFilter> }) {
    void navigate({
      search: (prev) => ({
        ...prev,
        view: "view" in next ? (next.view === "all" ? undefined : next.view) : prev.view,
        due: next.due ? formatDueFilters(next.due) : prev.due,
      }),
      replace: true,
      resetScroll: false,
    });
  }

  function setAssigneeView(view: AssigneeView) {
    setFilters({ view });
  }

  const tasks = useQuery(api.tasks.listAll, {
    assignedToMe: assigneeView === "mine",
  });

  // Discover projectId from the cached listAll result so optimistic updates
  // can patch both the project board cache and the Tasks board cache.
  const moveTask = useMutation(api.tasks.move).withOptimisticUpdate((store, args) => {
    const projectId =
      store
        .getQuery(api.tasks.listAll, { assignedToMe: true })
        ?.find((task) => task._id === args.taskId)?.projectId ??
      store
        .getQuery(api.tasks.listAll, { assignedToMe: false })
        ?.find((task) => task._id === args.taskId)?.projectId;
    if (projectId) {
      moveTaskOptimistic(projectId)(store, args);
    }
  });

  const filteredTasks = useMemo(() => {
    if (!tasks) {
      return undefined;
    }
    const today = startOfToday();
    return tasks.filter((task) => {
      if (assigneeView === "unassigned" && task.assigneeSubject) {
        return false;
      }
      if (!matchesDueFilters(task, dueFilters, today)) {
        return false;
      }
      return true;
    });
  }, [tasks, assigneeView, dueFilters]);

  const hasActiveFilters = assigneeView !== "all" || dueFilters.size > 0;

  function clearFilters() {
    setFilters({ view: "all", due: new Set() });
  }

  function toggleDueFilter(filter: DueFilter) {
    const next = new Set(dueFilters);
    if (next.has(filter)) {
      next.delete(filter);
    } else {
      next.add(filter);
    }
    setFilters({ due: next });
  }

  async function handleDrop(taskId: Id<"tasks">, status: Status, insertIndex: number) {
    // Drop indices come from the filtered board the user is looking at.
    const board = filteredTasks ?? [];
    const moving = board.find((item) => item._id === taskId);
    if (!moving) {
      return;
    }

    const visualDest = board
      .filter((item) => item.status === status)
      .sort((a, b) => a.position - b.position);

    // Skip the write when the card is dropped back into its current slot.
    if (moving.status === status) {
      const currentIndex = visualDest.findIndex((item) => item._id === taskId);
      if (insertIndex === currentIndex || insertIndex === currentIndex + 1) {
        return;
      }
    }

    // Positions are per-project, so map the visual drop index onto the subset
    // of same-project tasks before computing the fractional position.
    let sameProjectIndex = 0;
    for (let i = 0; i < insertIndex && i < visualDest.length; i++) {
      const item = visualDest[i];
      if (item._id !== taskId && item.projectId === moving.projectId) {
        sameProjectIndex++;
      }
    }
    const dest = board
      .filter((item) => item.status === status && item.projectId === moving.projectId)
      .sort((a, b) => a.position - b.position);
    const position = positionFor(dest, sameProjectIndex, taskId);

    try {
      await moveTask({ taskId, status, position });
    } catch (error) {
      if (dataFromError(error)?.code === "INCOMPLETE_SUBTASKS") {
        incompleteSubtasksToast(error, () =>
          moveTask({
            taskId,
            status,
            position,
            confirmIncompleteSubtasks: true,
          }),
        );
        return;
      }
      toast.error(messageFromError(error, "Could not move the task."));
    }
  }

  if (filteredTasks === undefined) {
    return (
      <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-heading text-lg font-medium">Tasks</h1>
        </div>
        <BoardSkeleton />
      </section>
    );
  }

  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
      <div className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-heading text-lg font-medium">
            Tasks
            {filteredTasks && hasActiveFilters ? (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {filteredTasks.length} shown
              </span>
            ) : null}
          </h1>
          <div className="flex items-center gap-2">
            {hasActiveFilters ? (
              <Button
                data-testid="clear-tasks-filters"
                onClick={clearFilters}
                size="sm"
                variant="ghost"
              >
                Clear filters
              </Button>
            ) : null}
            <AddTaskButton />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <div aria-label="Assignee" className="inline-flex items-center gap-1" role="radiogroup">
            {assigneeViews.map((view) => (
              <button
                aria-checked={assigneeView === view.value}
                className={cn(chipClass, assigneeView === view.value ? chipActive : chipIdle)}
                key={view.value}
                onClick={() => setAssigneeView(view.value)}
                role="radio"
                type="button"
              >
                {view.label}
              </button>
            ))}
          </div>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          <FilterChip active={dueFilters.has("overdue")} onClick={() => toggleDueFilter("overdue")}>
            Overdue
          </FilterChip>
          <FilterChip active={dueFilters.has("dueSoon")} onClick={() => toggleDueFilter("dueSoon")}>
            Due soon
          </FilterChip>
          <FilterChip
            active={dueFilters.has("noDueDate")}
            onClick={() => toggleDueFilter("noDueDate")}
          >
            No due date
          </FilterChip>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          <FilterChip
            active={groupByDue}
            onClick={() =>
              void navigate({
                search: (prev) => ({
                  ...prev,
                  group: groupByDue ? undefined : "due",
                }),
                replace: true,
                resetScroll: false,
              })
            }
          >
            By due date
          </FilterChip>
        </div>
      </div>
      {groupByDue ? (
        <DueDateList onOpenTask={openTask} tasks={filteredTasks} />
      ) : (
        <KanbanBoard onDrop={handleDrop} onOpenTask={openTask} showProject tasks={filteredTasks} />
      )}
      <TaskDialog
        commentId={null}
        onClose={closeTask}
        onNavigate={openTask}
        onProjectChange={() => undefined}
        siblings={
          groupByDue
            ? dueGroups(filteredTasks).flatMap((group) => group.tasks.map((task) => task._id))
            : boardOrder(filteredTasks)
        }
        taskId={openTaskId}
      />
    </section>
  );
}

type ListTask = NonNullable<FunctionReturnType<typeof api.tasks.listAll>>[number];

/** Overdue, Today, This week, Later and No date, earliest first. */
function dueGroups(tasks: Array<ListTask>) {
  const today = toDueDate(new Date());
  const weekEnd = dueDateFromToday(7);
  const groups = [
    { label: "Overdue", tasks: [] as Array<ListTask> },
    { label: "Today", tasks: [] as Array<ListTask> },
    { label: "Next 7 days", tasks: [] as Array<ListTask> },
    { label: "Later", tasks: [] as Array<ListTask> },
    { label: "No due date", tasks: [] as Array<ListTask> },
  ];
  const open = tasks.filter((task) => task.status !== "done");
  for (const task of open) {
    const due = task.dueDate;
    const group = !due
      ? groups[4]
      : due < today
        ? groups[0]
        : due === today
          ? groups[1]
          : due <= weekEnd
            ? groups[2]
            : groups[3];
    group.tasks.push(task);
  }
  for (const group of groups) {
    group.tasks.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  }
  return groups.filter((group) => group.tasks.length > 0);
}

/** Open tasks as a list grouped by when they're due. */
function DueDateList({
  tasks,
  onOpenTask,
}: {
  tasks: Array<ListTask>;
  onOpenTask: (taskId: Id<"tasks">) => void;
}) {
  const groups = dueGroups(tasks);
  if (groups.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Nothing open here.
      </p>
    );
  }
  return (
    <div className="grid gap-5">
      {groups.map((group) => (
        <section className="grid gap-2" key={group.label}>
          <h2
            className={cn(
              "flex items-center gap-2 text-sm font-medium",
              group.label === "Overdue" && "text-destructive",
            )}
          >
            {group.label}
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {group.tasks.length}
            </span>
          </h2>
          <ul className="divide-y rounded-lg border">
            {group.tasks.map((task) => (
              <li key={task._id}>
                <button
                  className="w-full px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                  onClick={() => onOpenTask(task._id)}
                  type="button"
                >
                  <TaskItem
                    assigneeName={task.assigneeName}
                    dueDate={task.dueDate}
                    project={{
                      name: task.projectName,
                      icon: task.projectIcon,
                      color: task.projectColor,
                    }}
                    status={task.status}
                    title={task.title}
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
