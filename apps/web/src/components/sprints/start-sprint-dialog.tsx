import { useMutation } from "convex/react";
import { useQuery } from "@/lib/query";
import { Play } from "vadivam-react";
import type { ReactNode } from "react";
import { useState } from "react";

import { api } from "@neram/convex/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { durationArg, durationValue, parseDuration } from "./duration-dialog";
import type { SprintDuration } from "./duration-dialog";
import { runToast } from "./shared";

export function StartSprintDialog({ trigger }: { trigger: ReactNode }) {
  const context = useQuery(api.organizations.current);
  const start = useMutation(api.sprints.start);
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState("");
  const [duration, setDuration] = useState<SprintDuration>("2");

  function setDialogOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setGoal("");
      setDuration(durationValue(context?.settings?.sprintDuration));
    }
  }

  return (
    <Dialog onOpenChange={setDialogOpen} open={open}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start a Sprint</DialogTitle>
          <DialogDescription>Start empty, then pick the tasks to focus on.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="new-sprint-goal">Goal (optional)</Label>
            <Textarea
              autoFocus
              id="new-sprint-goal"
              maxLength={500}
              onChange={(event) => setGoal(event.target.value)}
              placeholder="What should this Sprint get done?"
              value={goal}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="new-sprint-duration">Duration</Label>
            <Select
              onValueChange={(next) => {
                const parsed = parseDuration(next);
                if (parsed) {
                  setDuration(parsed);
                }
              }}
              value={duration}
            >
              <SelectTrigger className="w-full" id="new-sprint-duration">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 Week</SelectItem>
                <SelectItem value="2">2 Weeks</SelectItem>
                <SelectItem value="4">4 Weeks</SelectItem>
                <SelectItem value="open">No End Date</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            onClick={() => {
              runToast(
                start({
                  goal: goal.trim() || undefined,
                  duration: durationArg(duration),
                }),
                {
                  success: "Sprint started.",
                  error: "Could not start the Sprint.",
                },
              );
              setOpen(false);
            }}
          >
            <Play /> Start Sprint
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
