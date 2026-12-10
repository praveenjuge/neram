import { useMutation } from "convex/react"
import { useQuery } from "@/lib/query"
<<<<<<< HEAD
import { CornerDownLeft, Plus } from "vadivam-react"
=======
import { Plus } from "vadivam-react"
>>>>>>> origin/main
import type { FormEvent, ReactNode } from "react"
import { useState } from "react"
import { toast } from "sonner"

import { api } from "@neram/convex/api"
import type { Id } from "@neram/convex/data-model"
import { useControlledOpen } from "@/components/project-dialogs/shared"
import { messageFromError } from "@/lib/errors"
import { createTaskOptimistic } from "@/lib/optimistic"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import {
  AssigneeField,
  DueDateField,
  ProjectField,
  TaskDescriptionInput,
  TaskSheet,
  TaskTitleInput,
  UNASSIGNED,
} from "./task-fields"

/** The one task dialog's size, shared by create and view. */
export const taskDialogClassName =
  "max-h-[calc(100dvh-2rem)] max-w-2xl gap-0 overflow-hidden p-0 sm:max-w-2xl"

/**
 * The one task-create dialog, shared by every surface. It renders the same
 * `TaskSheet` as an open task, so creating and viewing look alike.
 * - Pass `projectId` to default the picker to that project (project board,
 *   dashboard rows, sidebar menu); the picker stays editable.
 * - Omit it for a fully global picker (Tasks board, Sprint, FAB).
 * Opening works uncontrolled with a `trigger`, or controlled via `open` +
 * `onOpenChange` (the sidebar's dropdown menu).
 */
export function NewTaskDialog({
  projectId,
  open: openProp,
  onOpenChange,
  trigger,
}: {
  projectId?: Id<"projects">
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactNode
}) {
  const projects = useQuery(api.projects.names)
  const createTask = useMutation(api.tasks.create).withOptimisticUpdate(
    (store, args) => createTaskOptimistic(args.projectId)(store, args)
  )
  const [open, setOpen] = useControlledOpen(openProp, onOpenChange)
  const [selectedProjectId, setSelectedProjectId] = useState<
    Id<"projects"> | undefined
  >(projectId)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [assigneeSubject, setAssigneeSubject] = useState(UNASSIGNED)
  const [assigneeName, setAssigneeName] = useState<string | null>(null)
  const effectiveProjectId =
    selectedProjectId ?? projectId ?? projects?.[0]?._id

  function reset() {
    setTitle("")
    setDescription("")
    setDueDate("")
    setAssigneeSubject(UNASSIGNED)
    setAssigneeName(null)
    setSelectedProjectId(projectId ?? projects?.[0]?._id)
  }

  // Clear the form each time the dialog opens. Runs during render on the
  // open-state transition so it also covers controlled opens (the sidebar's
  // dropdown), where the Dialog's own onOpenChange never fires.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) reset()
  }

  function submit() {
    const nextTitle = title.trim()
    if (!nextTitle) return
    if (!effectiveProjectId) {
      toast.error("Choose a project for this task.")
      return
    }

    // Fire optimistically: the card appears instantly and is its own
    // confirmation, so no success toast; only failures surface.
    void createTask({
      projectId: effectiveProjectId,
      title: nextTitle.slice(0, 120),
      description: description.trim() || undefined,
      dueDate: dueDate || undefined,
      assigneeSubject:
        assigneeSubject === UNASSIGNED ? undefined : assigneeSubject,
      assigneeName:
        assigneeSubject === UNASSIGNED
          ? undefined
          : (assigneeName ?? undefined),
    }).catch((error) =>
      toast.error(messageFromError(error, "Could not add the task."))
    )
    setOpen(false)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (nextOpen) reset()
      }}
      open={open}
    >
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className={taskDialogClassName} showCloseButton={false}>
        <DialogTitle className="sr-only">New task</DialogTitle>
        <DialogDescription className="sr-only">
          New tasks start in the Todo column of the chosen project.
        </DialogDescription>
        <form onSubmit={onSubmit}>
          <TaskSheet
            description={
              <TaskDescriptionInput
                data-testid="task-description-input"
                onChange={(event) => setDescription(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    (event.metaKey || event.ctrlKey) &&
                    event.key === "Enter"
                  ) {
                    event.preventDefault()
                    submit()
                  }
                }}
                value={description}
              />
            }
            footer={
              <>
                <p className="mr-auto text-xs text-muted-foreground max-sm:hidden">
                  Starts in Todo
                </p>
                <Button
                  className="max-sm:w-full"
                  data-testid="create-task-button"
                  disabled={!effectiveProjectId || !title.trim()}
                  type="submit"
                >
                  Add task
                  <CornerDownLeft className="opacity-60" />
                </Button>
              </>
            }
            project={
              <ProjectField
                enabled={open}
                onChange={setSelectedProjectId}
                value={effectiveProjectId}
              />
            }
            properties={
              <>
                <AssigneeField
                  enabled={open}
                  onChange={(subject, name) => {
                    setAssigneeSubject(subject)
                    setAssigneeName(name)
                  }}
                  value={assigneeSubject}
                />
                <DueDateField onChange={setDueDate} value={dueDate} />
              </>
            }
            title={
              <TaskTitleInput
                autoFocus
                data-testid="task-title-input"
                onChange={(event) =>
                  setTitle(event.target.value.replace(/\n/g, " "))
                }
                onKeyDown={(event) => {
                  // Enter adds the task; the title never holds a line break.
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    submit()
                  }
                }}
                value={title}
              />
            }
          />
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The page-header "Add task" button. Each page shows one; on phones the
 * floating button takes its place. The tooltip teaches the `C` shortcut.
 */
export function AddTaskButton({ projectId }: { projectId?: Id<"projects"> }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button className="max-md:hidden" onClick={() => setOpen(true)}>
            <Plus /> Add task
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          Add task <Kbd>C</Kbd>
        </TooltipContent>
      </Tooltip>
      <NewTaskDialog onOpenChange={setOpen} open={open} projectId={projectId} />
    </>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd
      className="rounded bg-background/20 px-1 font-mono text-[10px]"
      data-slot="kbd"
    >
      {children}
    </kbd>
  )
}
