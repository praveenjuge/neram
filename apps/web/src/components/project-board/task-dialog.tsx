import { useQuery } from "@/lib/query"
import { useMutation } from "convex/react"
import type { FunctionReturnType } from "convex/server"
import {
  Check,
  ChevronDown,
  ChevronUp,
  Ellipsis as MoreHorizontal,
  Trash as Trash2,
} from "vadivam-react"
import { useRef, useState } from "react"
import { toast } from "sonner"

import { api } from "@neram/convex/api"
import {
  moveTaskAnywhereOptimistic,
  removeTaskOptimistic,
  updateTaskOptimistic,
} from "@/lib/optimistic"
import type { Id } from "@neram/convex/data-model"
import { AssigneeSelect, UNASSIGNED } from "@/components/assignee-select"
import { DueDatePicker } from "@/components/due-date-picker"
import { formatDate } from "@/lib/dates"
import { ProjectSelect } from "@/components/project-select"
import { incompleteSubtasksToast } from "@/components/project-board/incomplete-subtasks-toast"
import { TaskComments } from "@/components/project-board/task-comments"
import { TaskSubtasks } from "@/components/project-board/task-subtasks"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { MiniMarkdown } from "@/lib/mini-markdown"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { dataFromError, messageFromError } from "@/lib/errors"
import { cn } from "@/lib/utils"

import { columns, type Status } from "./board-shared"

export function TaskDialog({
  taskId,
  commentId,
  onClose,
  onProjectChange,
  siblings,
  onNavigate,
}: {
  taskId: Id<"tasks"> | null
  commentId: Id<"taskComments"> | null
  onClose: () => void
  onProjectChange: (projectId: Id<"projects">) => void
  /** Tasks in the order the page shows them, for previous and next. */
  siblings?: Id<"tasks">[]
  onNavigate?: (taskId: Id<"tasks">) => void
}) {
  const index = taskId && siblings ? siblings.indexOf(taskId) : -1
  const previous = index > 0 ? siblings?.[index - 1] : undefined
  const next =
    index >= 0 && siblings && index < siblings.length - 1
      ? siblings[index + 1]
      : undefined

  return (
    <Sheet onOpenChange={(open) => !open && onClose()} open={taskId !== null}>
      <SheetContent
        className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:sm:max-w-3xl"
        data-testid="task-dialog"
        onKeyDown={(event) => {
          // J and K step through the page's tasks, like in a mail app.
          if (!onNavigate || isTypingTarget(event.target)) return
          if (event.metaKey || event.ctrlKey || event.altKey) return
          if (event.key === "j" && next) onNavigate(next)
          if (event.key === "k" && previous) onNavigate(previous)
        }}
      >
        <SheetTitle className="sr-only">Task details</SheetTitle>
        {onNavigate && siblings && index >= 0 ? (
          <div className="flex items-center gap-1 border-b px-3 py-2 pr-14 text-xs text-muted-foreground">
            <Button
              aria-label="Previous task"
              disabled={!previous}
              onClick={() => previous && onNavigate(previous)}
              size="icon-sm"
              title="Previous task (K)"
              variant="ghost"
            >
              <ChevronUp />
            </Button>
            <Button
              aria-label="Next task"
              disabled={!next}
              onClick={() => next && onNavigate(next)}
              size="icon-sm"
              title="Next task (J)"
              variant="ghost"
            >
              <ChevronDown />
            </Button>
            <span className="tabular-nums">
              {index + 1} of {siblings.length}
            </span>
          </div>
        ) : null}
        {taskId ? (
          <TaskView
            commentId={commentId}
            key={taskId}
            onClose={onClose}
            onProjectChange={onProjectChange}
            taskId={taskId}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function isTypingTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null
  const tag = element?.tagName
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    Boolean(element?.isContentEditable) ||
    element?.getAttribute("role") === "combobox"
  )
}

function TaskView({
  taskId,
  commentId,
  onClose,
  onProjectChange,
}: {
  taskId: Id<"tasks">
  commentId: Id<"taskComments"> | null
  onClose: () => void
  onProjectChange: (projectId: Id<"projects">) => void
}) {
  const task = useQuery(api.tasks.get, { taskId })
  if (task === undefined) {
    return (
      <div className="grid min-h-96 place-items-center">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  }
  if (task === null) {
    return (
      <div className="grid min-h-96 place-items-center gap-3 p-8 text-center">
        <div>
          <p className="font-medium">Task unavailable</p>
          <p className="mt-1 text-sm text-muted-foreground">
            It was deleted, moved somewhere you cannot access, or the link is
            invalid.
          </p>
        </div>
        <Button onClick={onClose} variant="outline">
          Close
        </Button>
      </div>
    )
  }
  return (
    <div className="grid lg:grid-cols-[minmax(0,3fr)_minmax(15rem,1fr)]">
      <main className="grid content-start gap-6 p-5 text-sm">
        <InlineFields task={task} />
        <TaskSubtasks taskId={task._id} />
        <TaskComments targetCommentId={commentId} taskId={task._id} />
      </main>
      <TaskMetadata
        onClose={onClose}
        onProjectChange={onProjectChange}
        task={task}
      />
    </div>
  )
}

type TaskDetail = NonNullable<FunctionReturnType<typeof api.tasks.get>>

function InlineFields({ task }: { task: TaskDetail }) {
  const update = useMutation(api.tasks.update).withOptimisticUpdate(
    updateTaskOptimistic
  )
  const [title, setTitle] = useState(task.title)
  const [description, setDescription] = useState(task.description ?? "")
  const [editingTitle, setEditingTitle] = useState(false)
  const [editingDescription, setEditingDescription] = useState(false)
  const [conflict, setConflict] = useState<{
    field: "title" | "description"
    latestValue: string
  } | null>(null)
  const cancelTitle = useRef(false)
  const cancelDescription = useRef(false)
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // A quiet "Saved" next to the title after each change lands.
  function showSaved() {
    setSaved(true)
    clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 2000)
  }

  async function saveTitle(expectedTitle = task.title) {
    const next = title.trim()
    if (!next || next === task.title) return
    try {
      await update({ taskId: task._id, title: next, expectedTitle })
      setConflict(null)
      showSaved()
    } catch (error) {
      const data = dataFromError(error)
      if (data?.code === "EDIT_CONFLICT") {
        setConflict({
          field: "title",
          latestValue: String(data.latestValue ?? ""),
        })
        return
      }
      toast.error(messageFromError(error, "Could not update the title."))
    }
  }

  async function saveDescription(
    expectedDescription = task.description ?? null
  ) {
    if (description.trim() === (task.description ?? "")) return
    try {
      await update({
        taskId: task._id,
        description,
        expectedDescription,
      })
      setConflict(null)
      showSaved()
    } catch (error) {
      const data = dataFromError(error)
      if (data?.code === "EDIT_CONFLICT") {
        setConflict({
          field: "description",
          latestValue: String(data.latestValue ?? ""),
        })
        return
      }
      toast.error(messageFromError(error, "Could not update the description."))
    }
  }

  function conflictActions(field: "title" | "description") {
    if (conflict?.field !== field) return null
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 p-2 text-sm">
        <span className="mr-auto">This field changed elsewhere.</span>
        <Button
          onClick={() => {
            if (field === "title") setTitle(conflict.latestValue)
            else setDescription(conflict.latestValue)
            setConflict(null)
          }}
          size="sm"
          variant="ghost"
        >
          Use latest
        </Button>
        <Button
          onClick={() =>
            void (field === "title"
              ? saveTitle(conflict.latestValue)
              : saveDescription(conflict.latestValue || null))
          }
          size="sm"
          variant="outline"
        >
          Keep mine
        </Button>
      </div>
    )
  }

  return (
    <section className="grid gap-2">
      <Input
        aria-label="Task title"
        // Below lg the close button sits over the title's right edge.
        className="-mx-2 h-auto w-[calc(100%-2rem)] rounded-lg bg-transparent px-2 py-1 font-heading text-lg font-medium hover:bg-muted/40 focus-visible:border-transparent focus-visible:bg-muted/40 focus-visible:ring-0 md:text-lg lg:w-[calc(100%+1rem)]"
        maxLength={120}
        onBlur={() => {
          setEditingTitle(false)
          if (cancelTitle.current) cancelTitle.current = false
          else void saveTitle()
        }}
        onChange={(event) => setTitle(event.target.value)}
        onFocus={() => {
          if (conflict?.field !== "title") setTitle(task.title)
          setEditingTitle(true)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
          if (event.key === "Escape") {
            cancelTitle.current = true
            setTitle(task.title)
            event.currentTarget.blur()
          }
        }}
        value={editingTitle || conflict?.field === "title" ? title : task.title}
      />
      {conflictActions("title")}
      <p
        aria-live="polite"
        className={cn(
          "-mt-1 flex h-4 items-center gap-1 text-xs text-muted-foreground transition-opacity",
          saved ? "opacity-100" : "opacity-0"
        )}
      >
        <Check className="size-3" /> Saved
      </p>
      {!editingDescription &&
      conflict?.field !== "description" &&
      task.description ? (
        <div
          aria-label="Edit description"
          className="-mx-2 min-h-20 cursor-text rounded-lg px-2 py-2 text-sm leading-6 break-words hover:bg-muted/40"
          onClick={() => {
            setDescription(task.description ?? "")
            setEditingDescription(true)
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              setDescription(task.description ?? "")
              setEditingDescription(true)
            }
          }}
          role="button"
          tabIndex={0}
        >
          <MiniMarkdown text={task.description} />
        </div>
      ) : (
        <Textarea
          autoFocus={editingDescription}
          aria-label="Task description"
          className="-mx-2 min-h-20 w-[calc(100%+1rem)] rounded-lg bg-transparent px-2 hover:bg-muted/40 focus-visible:border-transparent focus-visible:bg-muted/40 focus-visible:ring-0"
          maxLength={2000}
          onBlur={() => {
            setEditingDescription(false)
            if (cancelDescription.current) cancelDescription.current = false
            else void saveDescription()
          }}
          onChange={(event) => setDescription(event.target.value)}
          onFocus={() => {
            if (conflict?.field !== "description") {
              setDescription(task.description ?? "")
            }
            setEditingDescription(true)
          }}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault()
              event.currentTarget.blur()
            }
            if (event.key === "Escape") {
              cancelDescription.current = true
              setDescription(task.description ?? "")
              event.currentTarget.blur()
            }
          }}
          placeholder="Add a description… (Markdown works)"
          value={
            editingDescription || conflict?.field === "description"
              ? description
              : (task.description ?? "")
          }
        />
      )}
      {conflictActions("description")}
    </section>
  )
}

function TaskMetadata({
  task,
  onClose,
  onProjectChange,
}: {
  task: TaskDetail
  onClose: () => void
  onProjectChange: (projectId: Id<"projects">) => void
}) {
  const update = useMutation(api.tasks.update).withOptimisticUpdate(
    updateTaskOptimistic
  )
  const move = useMutation(api.tasks.move).withOptimisticUpdate(
    moveTaskAnywhereOptimistic
  )
  const changeProject = useMutation(api.tasks.changeProject)
  const remove = useMutation(api.tasks.remove).withOptimisticUpdate(
    removeTaskOptimistic
  )
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function changeStatus(status: Status) {
    try {
      await move({ taskId: task._id, status })
    } catch (error) {
      if (dataFromError(error)?.code === "INCOMPLETE_SUBTASKS") {
        incompleteSubtasksToast(
          error,
          () =>
            move({ taskId: task._id, status, confirmIncompleteSubtasks: true }),
          "Could not change the status."
        )
        return
      }
      toast.error(messageFromError(error, "Could not change the status."))
    }
  }

  async function moveProject(projectId: Id<"projects">) {
    try {
      await changeProject({ taskId: task._id, projectId })
      onProjectChange(projectId)
    } catch (error) {
      toast.error(messageFromError(error, "Could not move the task."))
    }
  }

  return (
    <aside className="border-t bg-muted/25 p-4 text-sm lg:border-t-0 lg:border-l">
      <div className="grid gap-3 lg:sticky lg:top-0">
        {/* Leave room for the dialog's close button in the top-right corner. */}
        <div className="grid gap-2 lg:pr-9">
          <Label>Status</Label>
          <Select
            onValueChange={(value) => void changeStatus(value as Status)}
            value={task.status}
          >
            <SelectTrigger className="w-full" data-testid="task-status-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {columns.map((column) => (
                <SelectItem key={column.key} value={column.key}>
                  <column.icon /> {column.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ProjectSelect
          id={`task-project-${task._id}`}
          onChange={(projectId) => void moveProject(projectId)}
          value={task.projectId}
        />
        <div className="grid gap-2">
          <Label>Due date</Label>
          <DueDatePicker
            onChange={(dueDate) => void update({ taskId: task._id, dueDate })}
            value={task.dueDate ?? ""}
          />
        </div>
        <AssigneeSelect
          id={`task-assignee-${task._id}`}
          onChange={(subject, name) =>
            void update({
              taskId: task._id,
              assigneeSubject: subject === UNASSIGNED ? "" : subject,
              assigneeName: name ?? undefined,
            })
          }
          value={task.assigneeSubject ?? UNASSIGNED}
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Created {formatDate(task.createdAt)} · Updated{" "}
            {formatDate(task.updatedAt)}
          </p>
          {!confirmDelete ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="Task actions"
                  size="icon-sm"
                  variant="ghost"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => setConfirmDelete(true)}
                >
                  <Trash2 /> Delete task…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        {confirmDelete ? (
          <div className="grid gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="text-sm">
              Delete this task, {task.totalSubtasks} subtasks, and{" "}
              {task.activeCommentCount} active comments?
            </p>
            <div className="flex gap-2">
              <Button
                onClick={() => setConfirmDelete(false)}
                size="sm"
                variant="ghost"
              >
                Cancel
              </Button>
              <Button
                data-testid="confirm-delete-task-button"
                onClick={() =>
                  void remove({ taskId: task._id, confirmCascade: true })
                    .then(() => {
                      toast.success("Task deleted.")
                      onClose()
                    })
                    .catch((error) =>
                      toast.error(
                        messageFromError(error, "Could not delete the task.")
                      )
                    )
                }
                size="sm"
                variant="destructive"
              >
                <Trash2 /> Delete
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  )
}
