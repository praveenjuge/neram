import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { useState } from "react";
import type { FormEvent } from "react";

import { api } from "@neram/convex/api";
import { FormError } from "@/components/auth-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { messageFromError } from "@/lib/errors";
import { workspaceHref } from "@/lib/workspace";

/** Name a new workspace, create it and open it. */
export function CreateWorkspaceForm({ autoFocus }: { autoFocus?: boolean }) {
  const create = useMutation(api.workspaces.create);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError(null);
    try {
      const { slug } = await create({ name: name.trim() });
      await navigate({ href: workspaceHref(slug) });
    } catch (error_) {
      setError(messageFromError(error_, "Could not create the workspace."));
      setWorking(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={(event) => void onSubmit(event)}>
      <div className="grid gap-2">
        <Label htmlFor="workspace-name">Workspace name</Label>
        <Input
          autoFocus={autoFocus}
          id="workspace-name"
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          placeholder="Acme Inc"
          required
          value={name}
        />
      </div>
      <FormError message={error} />
      <Button disabled={working || !name.trim()} type="submit">
        {working ? "Creating…" : "Create workspace"}
      </Button>
    </form>
  );
}

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create a workspace</DialogTitle>
          <DialogDescription>
            A workspace holds projects, tasks and the people who work on them.
          </DialogDescription>
        </DialogHeader>
        {open ? <CreateWorkspaceForm autoFocus /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** A rounded square with the workspace's first letter. */
export function WorkspaceMark({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 place-items-center rounded-md bg-foreground text-xs font-semibold text-background"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
