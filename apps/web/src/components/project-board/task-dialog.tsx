import { useQuery } from "@/lib/query"
import { useMutation } from "convex/react"
import type { FunctionReturnType } from "convex/server"
import {
  Check,
  ChevronDown,
  ChevronUp,
<<<<<<< HEAD
  Ellipsis as MoreHorizontal,
  Trash as Trash2,
} from "vadivam-react"
import type { ReactNode } from "react"
=======
  Ellipsis as MoreHorizontal,
  Trash as Trash2,
} from "vadivam-react"
>>>>>>> origin/main
import { useRef, useState } from "react"
import { toast } from "sonner"

import { api } from "@neram/convex/api"
import {
  moveTaskAnywhereOptimistic,
  removeTaskOptimistic,
  updateTaskOptimistic,
} from "@/lib/optimistic"
import type { Id } from "@neram/convex/data-model"
import { formatDate } from "@/lib/dates"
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
import { Spinner } from "@/components/ui/spinner"
import { dataFromError, messageFromError } from "@/lib/errors"

import { type Status } from "./board-shared"
import {
  AssigneeField,
  DueDateField,
  ProjectField,
  SectionLabel,
  StatusField,
  TaskDescriptionInput,
  TaskSheet,
  TaskTitleInput,
  UNASSIGNED,
} from "./task-fields"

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
  const navigation =
    onNavigate && siblings && index >= 0 ? (
      <div className="mr-1 flex items-center gap-0.5 text-xs text-muted-foreground">
        <span className="mr-1 tabular-nums max-sm:hidden">
          {index + 1} / {siblings.length}
        </span>
        <Button
          aria-label="Previous task"
          className="text-muted-foreground"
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
          className="text-muted-foreground"
          disabled={!next}
          onClick={() => next && onNavigate(next)}
          size="icon-sm"
          title="Next task (J)"
          variant="ghost"
        >
          <ChevronDown />
        </Button>
      </div>
    ) : null

  return (
    <Sheet onOpenChange={(open) => !open && onClose()} open={taskId !== null}>
      <SheetContent
        className="w-full gap-0 p-0 data-[side=right]:sm:max-w-2xl"
        data-testid="task-dialog"
        onKeyDown={(event) => {
          // J and K step through the page's tasks, like in a mail app.
          if (!onNavigate || isTypingTarget(event.target)) return
          if (event.metaKey || event.ctrlKey || event.altKey) return
          if (event.key === "j" && next) onNavigate(next)
          if (event.key === "k" && previous) onNavigate(previous)
        }}
        showCloseButton={false}
      >
        <SheetTitle className="sr-only">Task details</SheetTitle>
        {taskId ? (
          <TaskView
            commentId={commentId}
            key={taskId}
            navigation={navigation}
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

type TaskDetail = NonNullable<FunctionReturnType<typeof api.tasks.get>>

function TaskView({
  taskId,
  commentId,
  navigation,
  onClose,
  onProjectChange,
}: {
  taskId: Id<"tasks">
  navigation: ReactNode
  commentId: Id<"taskComments"> | null
  onClose: () => void
  onProjectChange: (projectId: Id<"projects">) => void
}) {
  const task = useQuery(api.tasks.get, { taskId })
  if (task === undefined) {
    return (
      <div className="grid min-h-80 place-items-center">
        <Spinner className="size-5 text-muted-foreground" />
      </div>
    )
  }
  if (task === null) {
    return (
      <div className="grid min-h-80 place-items-center gap-3 p-8 text-center">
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
    <LoadedTask
      commentId={commentId}
      navigation={navigation}
      onClose={onClose}
      onProjectChange={onProjectChange}
      task={task}
    />
  )
}

function LoadedTask({
  task,
  commentId,
  navigation,
  onClose,
  onProjectChange,
}: {
  task: TaskDetail
  navigation: ReactNode
  commentId: Id<"taskComments"> | null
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
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // A quiet "Saved" in the footer after each title or description edit lands.
  function showSaved() {
    setSaved(true)
    clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(() => setSaved(false), 2000)
  }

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
    if (projectId === task.projectId) return
    try {
      await changeProject({ taskId: task._id, projectId })
      onProjectChange(projectId)
    } catch (error) {
      toast.error(messageFromError(error, "Could not move the task."))
    }
  }

  function deleteTask() {
    void remove({ taskId: task._id, confirmCascade: true })
      .then(() => {
        toast.success("Task deleted.")
        onClose()
      })
      .catch((error) =>
        toast.error(messageFromError(error, "Could not delete the task."))
      )
  }

  return (
    <TaskSheet
      actions={
        <>
          {navigation}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                aria-label="Task actions"
                className="text-muted-foreground"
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
        </>
      }
      className="h-full max-h-none"
      description={
        <InlineText field="description" onSaved={showSaved} task={task} />
      }
      footer={
        confirmDelete ? (
          <>
            <p className="mr-auto min-w-0 text-xs">
              Delete this task
              {task.totalSubtasks ? `, ${task.totalSubtasks} subtasks` : ""}
              {task.activeCommentCount
                ? ` and ${task.activeCommentCount} comments`
                : ""}
              ?
            </p>
            <Button
              onClick={() => setConfirmDelete(false)}
              size="sm"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              data-testid="confirm-delete-task-button"
              onClick={deleteTask}
              size="sm"
              variant="destructive"
            >
              Delete
            </Button>
          </>
        ) : saved ? (
          <p
            aria-live="polite"
            className="flex items-center gap-1 text-xs text-muted-foreground"
          >
            <Check className="size-3" /> Saved
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Created {formatDate(task.createdAt)}
            {task.updatedAt - task.createdAt > 60_000
              ? ` · Updated ${formatDate(task.updatedAt)}`
              : ""}
          </p>
        )
      }
      project={
        <ProjectField
          onChange={(projectId) => void moveProject(projectId)}
          value={task.projectId}
        />
      }
      properties={
        <>
          <StatusField
            onChange={(status) => void changeStatus(status)}
            value={task.status}
          />
          <AssigneeField
            onChange={(subject, name) =>
              void update({
                taskId: task._id,
                assigneeSubject: subject === UNASSIGNED ? "" : subject,
                assigneeName: name ?? undefined,
              })
            }
            value={task.assigneeSubject ?? UNASSIGNED}
          />
          <DueDateField
            onChange={(dueDate) => void update({ taskId: task._id, dueDate })}
            value={task.dueDate ?? ""}
          />
        </>
      }
      title={<InlineText field="title" onSaved={showSaved} task={task} />}
    >
      <section className="grid gap-1.5">
        <SectionLabel>Subtasks</SectionLabel>
        <TaskSubtasks taskId={task._id} />
      </section>
      <section className="grid gap-2">
        <SectionLabel>Comments</SectionLabel>
        <TaskComments targetCommentId={commentId} taskId={task._id} />
      </section>
    </TaskSheet>
  )
}

/**
 * The title or description, edited in place: saves on blur (or Enter for
 * the title, ⌘/Ctrl+Enter for the description), reverts on Escape, and
 * offers a choice when someone else changed the same field meanwhile.
 */
function InlineText({
  task,
  field,
  onSaved,
}: {
  task: TaskDetail
  field: "title" | "description"
  onSaved: () => void
}) {
  const update = useMutation(api.tasks.update).withOptimisticUpdate(
    updateTaskOptimistic
  )
  const saved = field === "title" ? task.title : (task.description ?? "")
  const [draft, setDraft] = useState(saved)
  const [editing, setEditing] = useState(false)
  const [conflict, setConflict] = useState<string | null>(null)
  const cancel = useRef(false)

  async function save(
    expected: string | null = field === "title"
      ? task.title
      : (task.description ?? null)
  ) {
    const next = field === "title" ? draft.trim() : draft
    if (field === "title" && !next) return
    if (next.trim() === saved.trim() && conflict === null) return
    try {
      await update(
        field === "title"
          ? { taskId: task._id, title: next, expectedTitle: expected ?? "" }
          : {
              taskId: task._id,
              description: next,
              expectedDescription: expected,
            }
      )
      setConflict(null)
      onSaved()
    } catch (error) {
      const data = dataFromError(error)
      if (data?.code === "EDIT_CONFLICT") {
        setConflict(String(data.latestValue ?? ""))
        return
      }
      toast.error(messageFromError(error, `Could not update the ${field}.`))
    }
  }

  const shared = {
    onBlur: () => {
      setEditing(false)
      if (cancel.current) cancel.current = false
      else void save()
    },
    onFocus: () => {
      if (conflict === null) setDraft(saved)
      setEditing(true)
    },
    value: editing || conflict !== null ? draft : saved,
  }

  function onEscape(target: HTMLTextAreaElement) {
    cancel.current = true
    setDraft(saved)
    target.blur()
  }

  return (
    <>
      {field === "title" ? (
        <TaskTitleInput
          {...shared}
          onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.blur()
            }
            if (event.key === "Escape") onEscape(event.currentTarget)
          }}
        />
      ) : !editing && conflict === null && saved.trim() ? (
        // Show the description as Markdown until it's clicked.
        <div
          aria-label="Edit description"
          className="min-h-12 cursor-text py-0.5 text-sm leading-relaxed break-words text-foreground/90"
          onClick={() => {
            setDraft(saved)
            setEditing(true)
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              setDraft(saved)
              setEditing(true)
            }
          }}
          role="button"
          tabIndex={0}
        >
          <MiniMarkdown text={saved} />
        </div>
      ) : (
        <TaskDescriptionInput
          {...shared}
          autoFocus={editing}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault()
              event.currentTarget.blur()
            }
            if (event.key === "Escape") onEscape(event.currentTarget)
          }}
        />
      )}
      {conflict !== null ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs">
          <span className="mr-auto">This {field} changed elsewhere.</span>
          <Button
            onClick={() => {
              setDraft(conflict)
              setConflict(null)
            }}
            size="xs"
            variant="ghost"
          >
            Use latest
          </Button>
          <Button
            onClick={() => void save(conflict || null)}
            size="xs"
            variant="outline"
          >
            Keep mine
          </Button>
        </div>
      ) : null}
    </>
  )
}
