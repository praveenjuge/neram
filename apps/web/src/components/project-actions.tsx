import type { Id } from "@neram/convex/data-model";
import { Archive, Pencil, Plus } from "vadivam-react";
import { lazy, Suspense, useState } from "react";
import type { ReactNode } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Dialogs load on demand, when someone opens them.
const NewTaskDialog = lazy(() =>
  import("@/components/project-board/new-task-dialog").then((mod) => ({
    default: mod.NewTaskDialog,
  })),
);
const ArchiveProjectDialog = lazy(() =>
  import("@/components/project-dialogs/archive-project-dialog").then((mod) => ({
    default: mod.ArchiveProjectDialog,
  })),
);
const EditProjectDialog = lazy(() =>
  import("@/components/project-dialogs/edit-project-dialog").then((mod) => ({
    default: mod.EditProjectDialog,
  })),
);

export type ProjectActionsProject = {
  _id: Id<"projects">;
  name: string;
  icon?: string;
  color?: string;
  role: "org:admin" | "org:member";
};

type DialogKind = "add" | "edit" | "archive";

/**
 * The "⋯" menu for a project, the same in the sidebar, on the Projects page
 * and in the project header. The dropdown only chooses which dialog to open;
 * the dialogs render as siblings so they survive the dropdown closing.
 */
export function ProjectActions({
  project,
  trigger,
  side,
  align = "start",
}: {
  project: ProjectActionsProject;
  trigger: ReactNode;
  side?: "right" | "bottom";
  align?: "start" | "end";
}) {
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const onOpenChange = (next: boolean) => {
    if (!next) {
      setDialog(null);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align={align} side={side} sideOffset={8}>
          <DropdownMenuItem onSelect={() => setDialog("add")}>
            <Plus /> Add task
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            <Pencil /> Edit
          </DropdownMenuItem>
          {project.role === "org:admin" ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDialog("archive")}>
                <Archive /> Archive
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Suspense fallback={null}>
        {dialog === "add" ? (
          <NewTaskDialog onOpenChange={onOpenChange} open projectId={project._id} />
        ) : null}
        {dialog === "edit" ? (
          <EditProjectDialog
            color={project.color}
            icon={project.icon}
            id={project._id}
            name={project.name}
            onOpenChange={onOpenChange}
            open
            role={project.role}
          />
        ) : null}
        {dialog === "archive" && project.role === "org:admin" ? (
          <ArchiveProjectDialog
            id={project._id}
            name={project.name}
            onOpenChange={onOpenChange}
            open
          />
        ) : null}
      </Suspense>
    </>
  );
}
