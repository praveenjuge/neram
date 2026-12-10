import { Fragment, useState } from "react"
import type { ReactNode } from "react"
import { Plus } from "lucide-react"

import type { Id } from "@neram/convex/data-model"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DialogTrigger } from "@/components/ui/dialog"

import {
  columns,
  DropIndicator,
  type BoardTask,
  type Status,
} from "./board-shared"
import { TaskCard } from "./task-card"
import { NewTaskDialog } from "./new-task-dialog"

const DONE_PREVIEW = 5

export function KanbanBoard({
  tasks,
  onDrop,
  onOpenTask,
  showProject = false,
  visibleStatuses,
  renderTaskAction,
  projectId,
}: {
  tasks: BoardTask[]
  onDrop: (
    taskId: Id<"tasks">,
    status: Status,
    insertIndex: number
  ) => void | Promise<void>
  onOpenTask: (taskId: Id<"tasks">) => void
  /** Show each card's project chip (cross-project Tasks board). */
  showProject?: boolean
  /** Limit the board to the statuses that belong on this surface. */
  visibleStatuses?: Status[]
  /** Optional per-card action rendered separately from the card's open target. */
  renderTaskAction?: (task: BoardTask) => ReactNode
  /** Pin new-task creation to this project (project board). Omit for global picker. */
  projectId?: Id<"projects">
}) {
  const [draggingId, setDraggingId] = useState<Id<"tasks"> | null>(null)
  const [overColumn, setOverColumn] = useState<Status | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [showAllDone, setShowAllDone] = useState(false)

  const visibleColumns = visibleStatuses
    ? columns.filter((column) => visibleStatuses.includes(column.key))
    : columns

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-3",
        visibleColumns.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3"
      )}
    >
      {visibleColumns.map((column) => {
        const columnTasks = tasks
          .filter((task) => task.status === column.key)
          .sort((a, b) => a.position - b.position)
        const isOver = overColumn === column.key
        // A long Done column buries the rest of the board, so it shows the
        // first few cards until someone asks for the rest.
        const hiddenCount =
          column.key === "done" && !showAllDone
            ? Math.max(0, columnTasks.length - DONE_PREVIEW)
            : 0
        const shownTasks = hiddenCount
          ? columnTasks.slice(0, DONE_PREVIEW)
          : columnTasks
        return (
          <section
            aria-label={`${column.label} column`}
            className={cn(
              "group/column flex min-h-40 flex-col gap-3 rounded-xl bg-muted/40 p-2.5 transition-colors lg:min-h-72",
              isOver && "bg-muted ring-1 ring-border"
            )}
            data-testid={`column-${column.key}`}
            key={column.key}
            onDragLeave={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null
                )
              ) {
                setOverColumn((current) =>
                  current === column.key ? null : current
                )
                setOverIndex(null)
              }
            }}
            onDragOver={(event) => {
              if (!draggingId) return
              event.preventDefault()
              event.dataTransfer.dropEffect = "move"
              if (overColumn !== column.key) setOverColumn(column.key)
            }}
            onDrop={(event) => {
              event.preventDefault()
              const taskId = event.dataTransfer.getData(
                "text/plain"
              ) as Id<"tasks">
              const insertIndex =
                overColumn === column.key && overIndex !== null
                  ? overIndex
                  : columnTasks.length
              setOverColumn(null)
              setOverIndex(null)
              setDraggingId(null)
              if (taskId) void onDrop(taskId, column.key, insertIndex)
            }}
          >
            <div className="flex items-center justify-between px-1">
              <h2 className="flex items-center gap-2 text-sm font-medium">
                <column.icon className="size-4 text-muted-foreground" />
                {column.label}
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                {columnTasks.length}
              </span>
            </div>
            <div className="flex flex-1 flex-col gap-2">
              {shownTasks.map((task, index) => (
                <Fragment key={task._id}>
                  {isOver && overIndex === index ? <DropIndicator /> : null}
                  <TaskCard
                    isDragging={draggingId === task._id}
                    onDragEnd={() => {
                      setDraggingId(null)
                      setOverColumn(null)
                      setOverIndex(null)
                    }}
                    onDragStart={() => setDraggingId(task._id)}
                    onHover={() => {
                      setOverColumn(column.key)
                      setOverIndex(index)
                    }}
                    onOpen={() => onOpenTask(task._id)}
                    action={renderTaskAction?.(task)}
                    showProject={showProject}
                    task={task}
                  />
                </Fragment>
              ))}
              {isOver && overIndex === shownTasks.length ? (
                <DropIndicator />
              ) : null}
              {hiddenCount ? (
                <Button
                  className="w-full justify-start text-muted-foreground hover:text-foreground"
                  onClick={() => setShowAllDone(true)}
                  size="sm"
                  variant="ghost"
                >
                  Show {hiddenCount} more
                </Button>
              ) : null}
              <NewTaskDialog
                projectId={projectId}
                trigger={
                  <DialogTrigger asChild>
                    <Button
                      className="w-full justify-start gap-1.5 text-muted-foreground hover:text-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover/column:opacity-100"
                      size="sm"
                      variant="ghost"
                    >
                      <Plus className="size-3.5" /> Add task
                    </Button>
                  </DialogTrigger>
                }
              />
              <div
                aria-hidden
                className="min-h-8 flex-1"
                onDragOver={(event) => {
                  if (!draggingId) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = "move"
                  setOverColumn(column.key)
                  setOverIndex(shownTasks.length)
                }}
              />
            </div>
          </section>
        )
      })}
    </div>
  )
}
