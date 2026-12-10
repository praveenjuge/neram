import { cn } from "@/lib/utils"
import { ArrowRightLeft, ListChecks, MessageSquare } from "vadivam-react"
import type { ReactNode } from "react"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { TaskItem } from "@/components/task-item"

import { type BoardTask, columns, type Status } from "./board-shared"

/** Move keyboard focus to the next or previous card in the same column. */
function focusSibling(card: HTMLElement, step: 1 | -1) {
  const column = card.closest("section")
  if (!column) return
  const cards = [
    ...column.querySelectorAll<HTMLElement>('[data-testid="task-card"]'),
  ]
  cards[cards.indexOf(card) + step]?.focus()
}

export function TaskCard({
  task,
  isDragging,
  onDragStart,
  onDragEnd,
  onHover,
  onOpen,
  showProject = false,
  action,
  onMove,
  onPointerEnter,
  lean = false,
}: {
  task: BoardTask
  isDragging: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onHover: () => void
  onOpen: () => void
  /** Show the project chip (used on the cross-project Tasks board). */
  showProject?: boolean
  action?: ReactNode
  /** Move the card to another column: Alt/Shift+arrows, or the phone menu. */
  onMove?: (status: Status) => void
  /** Warm the task's data before it's opened. */
  onPointerEnter?: () => void
  /**
   * In long columns the browser skips laying out and painting cards that are
   * scrolled out of view. The padding keeps the focus ring visible inside
   * the card's containment box.
   */
  lean?: boolean
}) {
  const columnIndex = columns.findIndex((column) => column.key === task.status)
  return (
    <div
      className={cn(
        "group/task relative",
        lean &&
          "-m-1 p-1 [contain-intrinsic-size:auto_5rem] [content-visibility:auto]"
      )}
    >
      <Card
        aria-label={`Open ${task.title}`}
        className={cn(
          "cursor-grab gap-2 rounded-lg shadow-none transition-opacity outline-none focus-visible:ring-3 focus-visible:ring-ring/30 active:cursor-grabbing",
          isDragging && "opacity-50"
        )}
        data-task-id={task._id}
        data-testid="task-card"
        draggable
        onClick={onOpen}
        onFocus={onPointerEnter}
        onPointerEnter={onPointerEnter}
        onDragEnd={onDragEnd}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = "move"
          onHover()
        }}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move"
          event.dataTransfer.setData("text/plain", task._id)
          onDragStart()
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onOpen()
          } else if (
            onMove &&
            (event.altKey || event.shiftKey) &&
            (event.key === "ArrowLeft" || event.key === "ArrowRight")
          ) {
            const next =
              columns[columnIndex + (event.key === "ArrowLeft" ? -1 : 1)]
            if (!next) return
            event.preventDefault()
            onMove(next.key)
            // Keep focus on the card in its new column once it re-renders.
            const id = task._id
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(`[data-task-id="${id}"]`)
                ?.focus()
            )
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            focusSibling(
              event.currentTarget,
              event.key === "ArrowDown" ? 1 : -1
            )
          }
        }}
        role="button"
        size="sm"
        tabIndex={0}
      >
        <CardContent className={cn(action && "pr-10")}>
          <TaskItem
            assigneeName={task.assigneeName}
            dueDate={task.dueDate}
            project={
              showProject && task.projectName
                ? {
                    name: task.projectName,
                    icon: task.projectIcon,
                    color: task.projectColor,
                  }
                : undefined
            }
            status={task.status}
            title={task.title}
          />
          {task.totalSubtasks > 0 || task.activeCommentCount > 0 ? (
            <div className="mt-1.5 flex items-center gap-3 pl-6.5 text-xs text-muted-foreground">
              {task.totalSubtasks > 0 ? (
                <span className="flex items-center gap-1">
                  <ListChecks className="size-3.5" />
                  {task.completedSubtasks}/{task.totalSubtasks}
                </span>
              ) : null}
              {task.activeCommentCount > 0 ? (
                <span className="flex items-center gap-1">
                  <MessageSquare className="size-3.5" />
                  {task.activeCommentCount}
                </span>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
      {onMove ? (
        // Dragging doesn't work well on touch screens, so phones get a menu.
        <div
          className="absolute right-2 bottom-2 md:hidden"
          onClick={(event) => event.stopPropagation()}
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Move ${task.title}`}
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"
            >
              <ArrowRightLeft className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {columns
                .filter((column) => column.key !== task.status)
                .map((column) => (
                  <DropdownMenuItem
                    key={column.key}
                    onSelect={() => onMove(column.key)}
                  >
                    <column.icon /> Move to {column.label}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
      {action ? (
        <div
          className="absolute top-2 right-2"
          onClick={(event) => event.stopPropagation()}
        >
          {action}
        </div>
      ) : null}
    </div>
  )
}
