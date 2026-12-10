import { useQuery } from "convex-helpers/react/cache"
import { useMutation } from "convex/react"
import type { FunctionReturnType } from "convex/server"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router"

import { api } from "@neram/convex/api"
import type { Id } from "@neram/convex/data-model"
import {
  positionFor,
  type Status,
} from "@/components/project-board/board-shared"
import { KanbanBoard } from "@/components/project-board/kanban-board"
import { incompleteSubtasksToast } from "@/components/project-board/incomplete-subtasks-toast"
import { AddTaskButton } from "@/components/project-board/new-task-dialog"
import { TaskDialog } from "@/components/project-board/task-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { BoardSkeleton } from "@/components/route-skeleton"
import { parseDueDate } from "@/lib/dates"
import { dataFromError, messageFromError } from "@/lib/errors"
import { moveTaskOptimistic } from "@/lib/optimistic"
import { cn } from "@/lib/utils"
import {
  type AssigneeView,
  type DueFilter,
  formatDueFilters,
  parseDueFilters,
  validateTasksBoardSearch,
} from "@/lib/task-search"

export const Route = createFileRoute("/_app/w/$organizationSlug/tasks")({
  validateSearch: validateTasksBoardSearch,
  head: () => ({ meta: [{ title: "Tasks — Neram" }] }),
  component: TasksPage,
})

type Task = FunctionReturnType<typeof api.tasks.listAll>[number]

function startOfToday() {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  return date
}

function addDays(date: Date, days: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function isOverdue(task: Task, today: Date) {
  if (task.status === "done" || !task.dueDate) return false
  const due = parseDueDate(task.dueDate)
  if (!due) return false
  return due < today
}

function isDueSoon(task: Task, today: Date) {
  if (task.status === "done" || !task.dueDate) return false
  const due = parseDueDate(task.dueDate)
  if (!due) return false
  const soonEnd = addDays(today, 7)
  return due >= today && due <= soonEnd
}

function matchesDueFilters(
  task: Task,
  dueFilters: Set<DueFilter>,
  today: Date
) {
  if (dueFilters.size === 0) return true
  if (dueFilters.has("overdue") && isOverdue(task, today)) return true
  if (dueFilters.has("dueSoon") && isDueSoon(task, today)) return true
  if (dueFilters.has("noDueDate") && !task.dueDate) return true
  return false
}

const assigneeViews: { value: AssigneeView; label: string }[] = [
  { value: "mine", label: "Assigned to me" },
  { value: "unassigned", label: "Unassigned" },
  { value: "all", label: "All" },
]

function FilterChip({
  active,
  children,
  onClick,
}: {
  active: boolean
  children: React.ReactNode
  onClick: () => void
}) {
  return (
    <Badge
      asChild
      className={cn(
        "h-7 cursor-pointer px-2.5 text-xs select-none",
        !active && "bg-background hover:bg-muted"
      )}
      variant={active ? "default" : "outline"}
    >
      <button aria-pressed={active} onClick={onClick} type="button">
        {children}
      </button>
    </Badge>
  )
}

function TasksPage() {
  const router = useRouter()
  const navigate = useNavigate({ from: Route.fullPath })
  const search = Route.useSearch()
  const urlTaskId = search.task ?? null
  const assigneeView: AssigneeView = search.view ?? "mine"
  const dueFilters = useMemo(() => parseDueFilters(search.due), [search.due])

  // Drive the dialog from local state so it opens instantly on click. The URL
  // mirrors it for deep links and the back button, and state reconciles from
  // the URL on back/forward (same approach as the project board).
  const [openTaskId, setOpenTaskId] = useState<Id<"tasks"> | null>(urlTaskId)
  const [syncedTaskId, setSyncedTaskId] = useState<Id<"tasks"> | null>(
    urlTaskId
  )
  if (urlTaskId !== syncedTaskId) {
    setSyncedTaskId(urlTaskId)
    setOpenTaskId(urlTaskId)
  }

  function openTask(taskId: Id<"tasks">) {
    setOpenTaskId(taskId)
    void navigate({
      search: (prev) => ({ ...prev, task: taskId, comment: undefined }),
      state: (prev) => ({ ...prev, taskModal: true }),
      resetScroll: false,
    })
  }

  function closeTask() {
    setOpenTaskId(null)
    if (router.state.location.state.taskModal) {
      router.history.back()
      return
    }
    void navigate({
      search: (prev) => ({ ...prev, task: undefined, comment: undefined }),
      replace: true,
      resetScroll: false,
    })
  }

  // Which assignee slice is on the board; "mine" is the default view. "Mine"
  // is served by the server, "Unassigned" and "All" load every task across
  // accessible projects and filter client-side.
  function setFilters(next: { view?: AssigneeView; due?: Set<DueFilter> }) {
    void navigate({
      search: (prev) => ({
        ...prev,
        view:
          "view" in next
            ? next.view === "mine"
              ? undefined
              : next.view
            : prev.view,
        due: next.due ? formatDueFilters(next.due) : prev.due,
      }),
      replace: true,
      resetScroll: false,
    })
  }

  function setAssigneeView(view: AssigneeView) {
    setFilters({ view })
  }

  const tasks = useQuery(api.tasks.listAll, {
    assignedToMe: assigneeView === "mine",
  })

  // Discover projectId from the cached listAll result so optimistic updates
  // can patch both the project board cache and the Tasks board cache.
  const moveTask = useMutation(api.tasks.move).withOptimisticUpdate(
    (store, args) => {
      const projectId =
        store
          .getQuery(api.tasks.listAll, { assignedToMe: true })
          ?.find((task) => task._id === args.taskId)?.projectId ??
        store
          .getQuery(api.tasks.listAll, { assignedToMe: false })
          ?.find((task) => task._id === args.taskId)?.projectId
      if (projectId) {
        moveTaskOptimistic(projectId)(store, args)
      }
    }
  )

  const filteredTasks = useMemo(() => {
    if (!tasks) return undefined
    const today = startOfToday()
    return tasks.filter((task) => {
      if (assigneeView === "unassigned" && task.assigneeSubject) return false
      if (!matchesDueFilters(task, dueFilters, today)) return false
      return true
    })
  }, [tasks, assigneeView, dueFilters])

  const hasActiveFilters = assigneeView !== "mine" || dueFilters.size > 0

  function clearFilters() {
    setFilters({ view: "mine", due: new Set() })
  }

  function toggleDueFilter(filter: DueFilter) {
    const next = new Set(dueFilters)
    if (next.has(filter)) next.delete(filter)
    else next.add(filter)
    setFilters({ due: next })
  }

  async function handleDrop(
    taskId: Id<"tasks">,
    status: Status,
    insertIndex: number
  ) {
    // Drop indices come from the filtered board the user is looking at.
    const board = filteredTasks ?? []
    const moving = board.find((item) => item._id === taskId)
    if (!moving) return

    const visualDest = board
      .filter((item) => item.status === status)
      .sort((a, b) => a.position - b.position)

    // Skip the write when the card is dropped back into its current slot.
    if (moving.status === status) {
      const currentIndex = visualDest.findIndex((item) => item._id === taskId)
      if (insertIndex === currentIndex || insertIndex === currentIndex + 1) {
        return
      }
    }

    // Positions are per-project, so map the visual drop index onto the subset
    // of same-project tasks before computing the fractional position.
    let sameProjectIndex = 0
    for (let i = 0; i < insertIndex && i < visualDest.length; i++) {
      const item = visualDest[i]
      if (item._id !== taskId && item.projectId === moving.projectId) {
        sameProjectIndex++
      }
    }
    const dest = board
      .filter(
        (item) => item.status === status && item.projectId === moving.projectId
      )
      .sort((a, b) => a.position - b.position)
    const position = positionFor(dest, sameProjectIndex, taskId)

    try {
      await moveTask({ taskId, status, position })
    } catch (error) {
      if (dataFromError(error)?.code === "INCOMPLETE_SUBTASKS") {
        incompleteSubtasksToast(error, () =>
          moveTask({
            taskId,
            status,
            position,
            confirmIncompleteSubtasks: true,
          })
        )
        return
      }
      toast.error(messageFromError(error, "Could not move the task."))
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
    )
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
        <div className="flex flex-wrap items-center gap-2">
          <div
            aria-label="Assignee"
            className="inline-flex h-7 items-center rounded-full border bg-background p-0.5"
            role="radiogroup"
          >
            {assigneeViews.map((view) => (
              <button
                aria-checked={assigneeView === view.value}
                className={cn(
                  "h-full rounded-full px-2.5 text-xs transition",
                  assigneeView === view.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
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
          <FilterChip
            active={dueFilters.has("overdue")}
            onClick={() => toggleDueFilter("overdue")}
          >
            Overdue
          </FilterChip>
          <FilterChip
            active={dueFilters.has("dueSoon")}
            onClick={() => toggleDueFilter("dueSoon")}
          >
            Due soon
          </FilterChip>
          <FilterChip
            active={dueFilters.has("noDueDate")}
            onClick={() => toggleDueFilter("noDueDate")}
          >
            No due date
          </FilterChip>
        </div>
      </div>
      <KanbanBoard
        onDrop={handleDrop}
        onOpenTask={openTask}
        showProject
        tasks={filteredTasks}
      />
      <TaskDialog
        commentId={null}
        onClose={closeTask}
        onProjectChange={() => undefined}
        taskId={openTaskId}
      />
    </section>
  )
}
