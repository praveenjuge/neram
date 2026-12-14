import { useMutation } from "convex/react";
import { useQuery } from "@/lib/query";
import { CornerDownLeft, Plus } from "vadivam-react";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { useResetOnOpen } from "@/hooks/use-reset-on-open";
import { toast } from "sonner";

import { api } from "@neram/convex/api";
import type { Id } from "@neram/convex/data-model";
import { useControlledOpen } from "@/components/project-dialogs/shared";
import { messageFromError } from "@/lib/errors";
import { createTaskOptimistic } from "@/lib/optimistic";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  AssigneeField,
  DueDateField,
  ProjectField,
  TaskDescriptionInput,
  TaskSheet,
  TaskTitleInput,
  UNASSIGNED,
} from "./task-fields";

export const taskDialogClassName =
  "max-h-[calc(100dvh-2rem)] max-w-2xl gap-0 overflow-hidden p-0 sm:max-w-2xl";

export function NewTaskDialog({
  projectId,
  open: openProp,
  onOpenChange,
  trigger,
}: {
  projectId?: Id<"projects">;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
}) {
  const projects = useQuery(api.projects.names);
  const createTask = useMutation(api.tasks.create).withOptimisticUpdate((store, args) => {
    if (args.projectId) {
      createTaskOptimistic(args.projectId)(store, args);
    }
  });
  const [open, setOpen] = useControlledOpen(openProp, onOpenChange);
  const [selectedProjectId, setSelectedProjectId] = useState<Id<"projects"> | undefined>(projectId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [assigneeSubject, setAssigneeSubject] = useState(UNASSIGNED);
  const [assigneeName, setAssigneeName] = useState<string | null>(null);
  const effectiveProjectId = selectedProjectId ?? projectId ?? projects?.[0]?._id;

  function reset() {
    setTitle("");
    setDescription("");
    setDueDate("");
    setAssigneeSubject(UNASSIGNED);
    setAssigneeName(null);
    setSelectedProjectId(projectId ?? projects?.[0]?._id);
  }

  useResetOnOpen(open, reset);

  function submit() {
    const nextTitle = title.trim();
    if (!nextTitle) {
      return;
    }

    void createTask({
      projectId: effectiveProjectId,
      title: nextTitle.slice(0, 120),
      description: description.trim() || undefined,
      dueDate: dueDate || undefined,
      assigneeSubject: assigneeSubject === UNASSIGNED ? undefined : assigneeSubject,
      assigneeName: assigneeSubject === UNASSIGNED ? undefined : (assigneeName ?? undefined),
    }).catch((error: unknown) => toast.error(messageFromError(error, "Could not add the task.")));
    setOpen(false);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          reset();
        }
      }}
      open={open}
    >
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className={taskDialogClassName} showCloseButton={false}>
        <DialogTitle className="sr-only">New Task</DialogTitle>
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
                  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                    event.preventDefault();
                    submit();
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
                  disabled={!title.trim()}
                  type="submit"
                >
                  Add Task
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
                    setAssigneeSubject(subject);
                    setAssigneeName(name);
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
                onChange={(event) => setTitle(event.target.value.replaceAll("\n", " "))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    submit();
                  }
                }}
                value={title}
              />
            }
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddTaskButton({ projectId }: { projectId?: Id<"projects"> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button className="max-md:hidden" onClick={() => setOpen(true)}>
            <Plus /> Add Task
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          Add task <Kbd>C</Kbd>
        </TooltipContent>
      </Tooltip>
      <NewTaskDialog onOpenChange={setOpen} open={open} projectId={projectId} />
    </>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded bg-background/20 px-1 font-mono text-[10px]" data-slot="kbd">
      {children}
    </kbd>
  );
}
