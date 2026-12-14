import { useMutation } from "convex/react";
import { useQuery } from "@/lib/query";
import { CalendarClock } from "vadivam-react";
import { useState } from "react";

import { api } from "@neram/convex/api";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { runToast } from "./shared";

export type SprintDuration = "1" | "2" | "4" | "open";

const durationOptions: ReadonlyArray<SprintDuration> = ["1", "2", "4", "open"];
const durationValues = { 1: "1", 2: "2", 4: "4", open: "open" } as const;
const durationArgs = { "1": 1, "2": 2, "4": 4, open: "open" } as const;

/** The Select value for a workspace's saved Sprint duration. */
export function durationValue(saved: keyof typeof durationValues = 2): SprintDuration {
  return durationValues[saved];
}

/** The duration a Select value names, if it names one. */
export function parseDuration(value: string) {
  return durationOptions.find((option) => option === value);
}

/** The duration to send to the backend. */
export function durationArg(value: SprintDuration) {
  return durationArgs[value];
}

export function DurationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const context = useQuery(api.organizations.current);
  const initial = durationValue(context?.settings?.sprintDuration);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Default Sprint duration</DialogTitle>
          <DialogDescription>
            Applied when the next Sprint starts. The active Sprint does not change.
          </DialogDescription>
        </DialogHeader>
        {context === undefined ? (
          <Spinner aria-label="Loading settings" className="size-4 text-muted-foreground" />
        ) : (
          <DurationForm initial={initial} key={initial} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DurationForm({ initial, onDone }: { initial: SprintDuration; onDone: () => void }) {
  const updateDuration = useMutation(api.sprints.updateDuration);
  const [value, setValue] = useState<SprintDuration>(initial);

  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="sprint-duration">Duration</Label>
        <Select
          onValueChange={(next) => {
            const duration = parseDuration(next);
            if (duration) {
              setValue(duration);
            }
          }}
          value={value}
        >
          <SelectTrigger className="w-full" id="sprint-duration">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1">1 week</SelectItem>
            <SelectItem value="2">2 weeks</SelectItem>
            <SelectItem value="4">4 weeks</SelectItem>
            <SelectItem value="open">No fixed end date</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DialogFooter>
        <Button
          onClick={() => {
            runToast(
              updateDuration({
                duration: durationArg(value),
              }),
              {
                success: "Default duration updated.",
                error: "Could not update the duration.",
              },
            );
            onDone();
          }}
        >
          <CalendarClock /> Save duration
        </Button>
      </DialogFooter>
    </>
  );
}
