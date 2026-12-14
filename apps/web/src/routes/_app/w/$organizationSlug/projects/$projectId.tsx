import { useEffect, useState } from "react";

import { useQuery } from "@/lib/query";
import { useMutation } from "convex/react";
import { ArrowLeft } from "vadivam-react";
import { toast } from "sonner";

import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { api } from "@neram/convex/api";
import { boardOrder } from "@/components/project-board/board-shared";
import type { Id } from "@neram/convex/data-model";
import { dataFromError, messageFromError } from "@/lib/errors";
import { idFromString } from "@/lib/ids";
import { moveTaskOptimistic } from "@/lib/optimistic";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BoardSkeleton } from "@/components/route-skeleton";
import { validateTaskSearch } from "@/lib/task-search";

import { positionFor } from "@/components/project-board/board-shared";
import type { Status } from "@/components/project-board/board-shared";
import { KanbanBoard } from "@/components/project-board/kanban-board";
import { incompleteSubtasksToast } from "@/components/project-board/incomplete-subtasks-toast";
import { AddTaskButton } from "@/components/project-board/new-task-dialog";
import { getProjectColorText } from "@/lib/project-colors";
import { ProjectIcon } from "@/lib/project-icons";
import { TaskDialog } from "@/components/project-board/task-dialog";

export const Route = createFileRoute("/_app/w/$organizationSlug/projects/$projectId")({
  validateSearch: validateTaskSearch,
  head: () => ({ meta: [{ title: "Project — Neram" }] }),
  component: ProjectPage,
});

function ProjectPage() {
  const { organizationSlug, projectId } = Route.useParams();
  const projectIdArg = idFromString<"projects">(projectId);
  const project = useQuery(api.projects.get, { projectId: projectIdArg });
  const tasks = useQuery(api.tasks.list, { projectId: projectIdArg });
  const moveTask = useMutation(api.tasks.move).withOptimisticUpdate(
    moveTaskOptimistic(projectIdArg),
  );
  const router = useRouter();
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const urlTaskId = search.task ?? null;
  const projectName = project?.name;

  useEffect(() => {
    if (projectName) {
      document.title = `${projectName} — Neram`;
    }
  }, [projectName]);

  // Drive the dialog from local state so it opens instantly on click. We
  // still write the URL for deep links and the back button, then reconcile
  // local state whenever the URL itself changes (back/forward, deep link,
  // project move) by adjusting state during render, per the React docs.
  const [openTaskId, setOpenTaskId] = useState<Id<"tasks"> | null>(urlTaskId);
  const [syncedTaskId, setSyncedTaskId] = useState<Id<"tasks"> | null>(urlTaskId);
  if (urlTaskId !== syncedTaskId) {
    setSyncedTaskId(urlTaskId);
    setOpenTaskId(urlTaskId);
  }

  // A comment target only applies to the task named in the URL (a deep link),
  // never to a card the user just clicked.
  const commentId = openTaskId && openTaskId === urlTaskId ? (search.comment ?? null) : null;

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

  async function handleDrop(taskId: Id<"tasks">, status: Status, insertIndex: number) {
    const moving = tasks?.find((item) => item._id === taskId);
    if (!moving) {
      return;
    }
    const dest = (tasks ?? [])
      .filter((item) => item.status === status)
      .sort((a, b) => a.position - b.position);
    // Skip the write when the card is dropped back into its current slot.
    if (moving.status === status) {
      const currentIndex = dest.findIndex((item) => item._id === taskId);
      if (insertIndex === currentIndex || insertIndex === currentIndex + 1) {
        return;
      }
    }
    const position = positionFor(dest, insertIndex, taskId);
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

  if (project === undefined || tasks === undefined) {
    return (
      <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
        <div className="h-7 w-40 animate-pulse rounded bg-muted" aria-hidden="true" />
        <BoardSkeleton />
      </section>
    );
  }

  if (project === null) {
    return (
      <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 p-5">
        <Button asChild className="w-fit" size="sm" variant="ghost">
          <Link to="/w/$organizationSlug/tasks" params={{ organizationSlug }}>
            <ArrowLeft /> Back to Tasks
          </Link>
        </Button>
        <Card className="items-center gap-2 border border-dashed py-12 text-center shadow-none ring-0">
          <CardContent className="space-y-1">
            <p className="font-medium">Project not found</p>
            <p className="text-sm text-muted-foreground">
              It may have been removed, or the link is incorrect.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ProjectIcon
            className={`size-5 shrink-0 ${getProjectColorText(project.color)}`}
            name={project.icon}
          />
          <h1 className="truncate font-heading text-lg font-medium">{project.name}</h1>
        </div>
        <AddTaskButton projectId={projectIdArg} />
      </div>
      <KanbanBoard
        onDrop={handleDrop}
        onOpenTask={openTask}
        projectId={projectIdArg}
        tasks={tasks}
      />
      <TaskDialog
        commentId={commentId}
        onClose={closeTask}
        onNavigate={openTask}
        siblings={tasks ? boardOrder(tasks) : undefined}
        onProjectChange={(nextProjectId) => {
          if (!openTaskId) {
            return;
          }
          void navigate({
            params: { organizationSlug, projectId: nextProjectId },
            search: (prev) => ({ ...prev, task: openTaskId }),
            state: (prev) => prev,
            replace: true,
            resetScroll: false,
          });
        }}
        taskId={openTaskId}
      />
    </section>
  );
}
