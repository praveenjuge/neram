import { createFileRoute } from "@tanstack/react-router"
import { useQuery } from "convex/react"
import { CalendarClock, History, MoreHorizontal, Square } from "lucide-react"
import { useState } from "react"

import { api } from "@neram/convex/api"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AddTaskButton } from "@/components/project-board/new-task-dialog"
import {
  CurrentSprint,
  EndSprintDialog,
} from "@/components/sprints/current-sprint"
import { DurationDialog } from "@/components/sprints/duration-dialog"
import { HistorySheet } from "@/components/sprints/history-sheet"

export const Route = createFileRoute("/_app/w/$organizationSlug/sprints")({
  head: () => ({ meta: [{ title: "Sprint — Neram" }] }),
  component: SprintsPage,
})

type SprintDialog = "history" | "duration" | "end" | null

function SprintsPage() {
  const [dialog, setDialog] = useState<SprintDialog>(null)
  const current = useQuery(api.sprints.current)
  const unfinished =
    current?.tasks.filter((task) => task.status !== "done").length ?? 0
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(null)
  }

  return (
    <>
      <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-lg font-medium">Sprint</h1>
            <p className="text-sm text-muted-foreground">
              The work that matters now.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <AddTaskButton />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="More Sprint options"
                  size="icon"
                  variant="ghost"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setDialog("history")}>
                  <History /> History
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog("duration")}>
                  <CalendarClock /> Default duration
                </DropdownMenuItem>
                {current ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setDialog("end")}>
                      <Square /> End Sprint
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <CurrentSprint />
      </section>
      <HistorySheet onOpenChange={onOpenChange} open={dialog === "history"} />
      <DurationDialog
        onOpenChange={onOpenChange}
        open={dialog === "duration"}
      />
      <EndSprintDialog
        onOpenChange={onOpenChange}
        open={dialog === "end"}
        unfinished={unfinished}
      />
    </>
  )
}
