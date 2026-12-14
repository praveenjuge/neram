import { useMutation } from "convex/react";
import { FolderPlus } from "vadivam-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { useResetOnOpen } from "@/hooks/use-reset-on-open";
import { toast } from "sonner";

import { api } from "@neram/convex/api";
import { messageFromError } from "@/lib/errors";
import { createProjectOptimistic } from "@/lib/optimistic";
import { getProjectColorLabel, randomProjectColor } from "@/lib/project-colors";
import type { ProjectColorName } from "@/lib/project-colors";
import { randomProjectIcon } from "@/lib/project-icons";
import type { ProjectIconName } from "@/lib/project-icons";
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

export function NewProjectDialog({ open: openProp, onOpenChange, trigger }: DialogControlProps) {
  const createProject = useMutation(api.projects.create).withOptimisticUpdate(
    createProjectOptimistic,
  );
  const [open, setOpen] = useControlledOpen(openProp, onOpenChange);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<ProjectIconName>(randomProjectIcon);
  const [color, setColor] = useState<ProjectColorName>(randomProjectColor);

  useResetOnOpen(open, () => {
    setName("");
    setIcon(randomProjectIcon());
    setColor(randomProjectColor());
  });

  function shuffleAppearance() {
    setIcon(randomProjectIcon());
    setColor(randomProjectColor());
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = name.trim();
    if (!nextName) {
      toast.error("Project name is required.");
      return;
    }

    void createProject({ name: nextName.slice(0, 80), icon, color })
      .then(() => toast.success("Project created."))
      .catch((error: unknown) =>
        toast.error(messageFromError(error, "Could not create the project.")),
      );
    setOpen(false);
  }

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      {trigger}
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>New Project</DialogTitle>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={onSubmit}>
          <ProjectPreview color={color} icon={icon} name={name} onShuffle={shuffleAppearance} />
          <div className="grid gap-2">
            <Label htmlFor="project-name">Project Name</Label>
            <Input
              autoFocus
              data-testid="project-name-input"
              id="project-name"
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Website redesign"
              value={name}
            />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <Label>Color</Label>
              <span className="text-xs text-muted-foreground">{getProjectColorLabel(color)}</span>
            </div>
            <ColorPicker onChange={setColor} value={color} />
          </div>
          <div className="grid gap-2">
            <Label>Icon</Label>
            <IconPicker onChange={setIcon} value={icon} />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button data-testid="create-project-button" type="submit">
              <FolderPlus /> Create Project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
