import { useMutation } from "convex/react";
import { Archive } from "vadivam-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { useResetOnOpen } from "@/hooks/use-reset-on-open";
import { toast } from "sonner";

import { api } from "@neram/convex/api";
import type { Id } from "@neram/convex/data-model";
import { messageFromError } from "@/lib/errors";
import {
  archiveProjectOptimistic,
  unarchiveProjectOptimistic,
  updateProjectOptimistic,
} from "@/lib/optimistic";
import {
  DEFAULT_PROJECT_COLOR,
  getProjectColorLabel,
  randomProjectColor,
} from "@/lib/project-colors";
import { DEFAULT_PROJECT_ICON, randomProjectIcon } from "@/lib/project-icons";
import { cn } from "@/lib/utils";
import { ColorPicker } from "@/components/color-picker";
import { IconPicker } from "@/components/icon-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { ProjectPreview } from "./project-preview";
import { useControlledOpen } from "./shared";
import type { DialogControlProps } from "./shared";

type EditProjectDialogProps = DialogControlProps & {
  id: Id<"projects">;
  name: string;
  icon?: string;
  color?: string;
  role: "org:admin" | "org:member";
};

export function EditProjectDialog({
  id,
  name,
  icon,
  color,
  role,
  open: openProp,
  onOpenChange,
  trigger,
}: EditProjectDialogProps) {
  const updateProject = useMutation(api.projects.update).withOptimisticUpdate(
    updateProjectOptimistic,
  );
  const archiveProject = useMutation(api.projects.archive).withOptimisticUpdate(
    archiveProjectOptimistic,
  );
  const unarchiveProject = useMutation(api.projects.unarchive).withOptimisticUpdate(
    unarchiveProjectOptimistic,
  );
  const [open, setOpen] = useControlledOpen(openProp, onOpenChange);
  const [nextName, setNextName] = useState(name);
  const [nextIcon, setNextIcon] = useState<string>(icon ?? DEFAULT_PROJECT_ICON);
  const [nextColor, setNextColor] = useState<string>(color ?? DEFAULT_PROJECT_COLOR);
  const [confirmArchive, setConfirmArchive] = useState(false);

  useResetOnOpen(open, () => {
    setNextName(name);
    setNextIcon(icon ?? DEFAULT_PROJECT_ICON);
    setNextColor(color ?? DEFAULT_PROJECT_COLOR);
    setConfirmArchive(false);
  });

  function shuffleAppearance() {
    setNextIcon(randomProjectIcon());
    setNextColor(randomProjectColor());
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = nextName.trim();
    if (!trimmed) {
      toast.error("Project name is required.");
      return;
    }

    void updateProject({
      projectId: id,
      name: trimmed.slice(0, 80),
      icon: nextIcon,
      color: nextColor,
    })
      .then(() => toast.success("Project updated."))
      .catch((error: unknown) =>
        toast.error(messageFromError(error, "Could not update the project.")),
      );
    setOpen(false);
  }

  function onArchive() {
    void archiveProject({ projectId: id })
      .then(() =>
        toast.success(`Archived ${name}.`, {
          action: {
            label: "Undo",
            onClick: () =>
              void unarchiveProject({ projectId: id }).catch((error: unknown) =>
                toast.error(messageFromError(error, "Could not unarchive the project.")),
              ),
          },
        }),
      )
      .catch((error: unknown) =>
        toast.error(messageFromError(error, "Could not archive the project.")),
      );
    setOpen(false);
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      {trigger}
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Edit Project</DialogTitle>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={onSubmit}>
          <ProjectPreview
            color={nextColor}
            icon={nextIcon}
            name={nextName}
            onShuffle={shuffleAppearance}
          />
          <div className="grid gap-2">
            <Label htmlFor={`edit-project-name-${id}`}>Project Name</Label>
            <Input
              autoFocus
              data-testid="edit-project-name-input"
              id={`edit-project-name-${id}`}
              maxLength={80}
              onChange={(event) => setNextName(event.target.value)}
              placeholder="e.g. Website redesign"
              value={nextName}
            />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label>Color</Label>
              <span className="text-xs text-muted-foreground">
                {getProjectColorLabel(nextColor)}
              </span>
            </div>
            <ColorPicker onChange={setNextColor} value={nextColor} />
          </div>
          <div className="grid gap-2">
            <Label>Icon</Label>
            <IconPicker onChange={setNextIcon} value={nextIcon} />
          </div>
          {confirmArchive && role === "org:admin" ? (
            <div className="grid gap-3 rounded-2xl border border-border bg-muted/40 p-3">
              <p className="text-sm text-muted-foreground">
                This hides the project from the sidebar. You can unarchive or delete it later from
                the Archived page.
              </p>
              <div className="flex justify-end gap-2">
                <Button onClick={() => setConfirmArchive(false)} type="button" variant="ghost">
                  Cancel
                </Button>
                <Button
                  data-testid="confirm-archive-project-button"
                  onClick={onArchive}
                  type="button"
                >
                  <Archive /> Archive Project
                </Button>
              </div>
            </div>
          ) : null}
          <DialogFooter className={cn(role === "org:admin" && "sm:justify-between")}>
            {role === "org:admin" ? (
              <Button
                className={confirmArchive ? "invisible" : undefined}
                data-testid="archive-project-trigger"
                onClick={() => setConfirmArchive(true)}
                type="button"
                variant="outline"
              >
                <Archive /> Archive
              </Button>
            ) : null}
            <div className="flex gap-2">
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button data-testid="save-project-button" type="submit">
                Save Changes
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
