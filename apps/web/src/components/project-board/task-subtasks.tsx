import { useQuery } from "@/lib/query";
import { useMutation } from "convex/react";
import { Plus, Trash as Trash2 } from "vadivam-react";
import { useState } from "react";
import { toast } from "sonner";

import { api } from "@neram/convex/api";
import {
  createSubtaskOptimistic,
  removeSubtaskOptimistic,
  renameSubtaskOptimistic,
  setSubtaskCompletedOptimistic,
} from "@/lib/optimistic";
import type { Id } from "@neram/convex/data-model";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { messageFromError } from "@/lib/errors";
import { cn } from "@/lib/utils";

export function TaskSubtasks({ taskId }: { taskId: Id<"tasks"> }) {
  const [title, setTitle] = useState("");
  const rows = useQuery(api.subtasks.list, { taskId });
  const create = useMutation(api.subtasks.create).withOptimisticUpdate(createSubtaskOptimistic);

  async function add() {
    const next = title.trim();
    if (!next) {
      return;
    }
    // The row is already in the list; clear the field for the next one.
    setTitle("");
    try {
      await create({ taskId, title: next });
    } catch (error) {
      setTitle(next);
      toast.error(messageFromError(error, "Could not add the subtask."));
    }
  }

  return (
    <section className="grid" data-testid="task-subtasks">
      {rows?.length ? (
        <ul className="grid">
          {rows.map((row) => (
            <SubtaskRow key={row._id} row={row} />
          ))}
        </ul>
      ) : null}
      <label className="flex items-center gap-2 rounded-lg px-1 text-muted-foreground transition-colors focus-within:text-foreground hover:bg-muted/50">
        <Plus aria-hidden className="size-4 shrink-0" />
        <input
          aria-label="New subtask title"
          className="h-8 w-full min-w-0 bg-transparent px-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground"
          enterKeyHint="done"
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void add();
            }
          }}
          placeholder="Add a subtask"
          value={title}
        />
      </label>
    </section>
  );
}

function SubtaskRow({
  row,
}: {
  row: {
    _id: Id<"subtasks">;
    title: string;
    completed: boolean;
  };
}) {
  const [title, setTitle] = useState(row.title);
  const setCompleted = useMutation(api.subtasks.setCompleted).withOptimisticUpdate(
    setSubtaskCompletedOptimistic,
  );
  const rename = useMutation(api.subtasks.rename).withOptimisticUpdate(renameSubtaskOptimistic);
  const remove = useMutation(api.subtasks.remove).withOptimisticUpdate(removeSubtaskOptimistic);

  // Shown before the server confirms it; it can't be changed until then.
  const pending = row._id.startsWith("optimistic-");

  async function save() {
    const next = title.trim();
    if (!next || next === row.title) {
      setTitle(row.title);
      return;
    }
    try {
      await rename({ subtaskId: row._id, title: next });
    } catch (error) {
      setTitle(row.title);
      toast.error(messageFromError(error, "Could not rename the subtask."));
    }
  }

  return (
    <li className="group/subtask flex items-center gap-2 rounded-lg px-1 transition-colors hover:bg-muted/50">
      <Checkbox
        aria-label={row.completed ? "Reopen subtask" : "Complete subtask"}
        checked={row.completed}
        disabled={pending}
        onCheckedChange={(value) =>
          void setCompleted({ subtaskId: row._id, completed: value === true })
        }
      />
      <Input
        aria-label="Subtask title"
        className={cn(
          "h-8 border-0 bg-transparent px-1.5 shadow-none focus-visible:bg-transparent focus-visible:ring-0 dark:bg-transparent",
          row.completed && "text-muted-foreground line-through",
        )}
        maxLength={200}
        readOnly={pending}
        onBlur={() => void save()}
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            setTitle(row.title);
            event.currentTarget.blur();
          }
        }}
        value={title}
      />
      <Button
        aria-label="Delete subtask"
        className="opacity-0 transition-opacity group-focus-within/subtask:opacity-100 group-hover/subtask:opacity-100 max-md:opacity-100"
        disabled={pending}
        onClick={() => void remove({ subtaskId: row._id })}
        size="icon-sm"
        variant="ghost"
      >
        <Trash2 />
      </Button>
    </li>
  );
}
