import { useMutation } from "convex/react";
import { Archive } from "vadivam-react";
import { toast } from "sonner";

import { api } from "@neram/convex/api";
import { messageFromError } from "@/lib/errors";
import { archiveProjectOptimistic, unarchiveProjectOptimistic } from "@/lib/optimistic";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { useControlledOpen } from "./shared";
import type { ProjectRefProps } from "./shared";

export function ArchiveProjectDialog({
  id,
  name,
  open: openProp,
  onOpenChange,
  trigger,
}: ProjectRefProps) {
  const archiveProject = useMutation(api.projects.archive).withOptimisticUpdate(
    archiveProjectOptimistic,
  );
  const unarchiveProject = useMutation(api.projects.unarchive).withOptimisticUpdate(
    unarchiveProjectOptimistic,
  );
  const [open, setOpen] = useControlledOpen(openProp, onOpenChange);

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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Archive {name}?</DialogTitle>
          <DialogDescription>
            This hides the project and its tasks from the sidebar. You can unarchive or delete it
            later from Archived Projects.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </DialogClose>
          <Button data-testid="confirm-archive-project-button" onClick={onArchive} type="button">
            <Archive /> Archive Project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
