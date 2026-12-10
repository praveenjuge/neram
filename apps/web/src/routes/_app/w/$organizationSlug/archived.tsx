import { createFileRoute } from "@tanstack/react-router"
import { useMutation } from "convex/react"
import { usePaginatedQuery } from "@/lib/query"
import type { FunctionReturnType } from "convex/server"
import {
  ArchiveArrowUp as ArchiveRestore,
  Inbox,
  Trash as Trash2,
} from "vadivam-react"
import { useState } from "react"
import { toast } from "sonner"

import { api } from "@neram/convex/api"
import type { Id } from "@neram/convex/data-model"
import { DeleteProjectDialog } from "@/components/project-dialogs"
import { messageFromError } from "@/lib/errors"
import { unarchiveProjectOptimistic } from "@/lib/optimistic"
import { getProjectColorText } from "@/lib/project-colors"
import { ProjectIcon } from "@/lib/project-icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { DialogTrigger } from "@/components/ui/dialog"
import { DashboardSkeleton } from "@/components/route-skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/w/$organizationSlug/archived")({
  head: () => ({ meta: [{ title: "Archived — Neram" }] }),
  component: ArchivedPage,
})

type ArchivedProject = FunctionReturnType<
  typeof api.projects.listArchived
>["page"][number]

const PAGE_SIZE = 30

function ArchivedPage() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.projects.listArchived,
    {},
    { initialNumItems: PAGE_SIZE }
  )
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<Set<Id<"projects">>>(new Set())
  const unarchive = useMutation(api.projects.unarchive).withOptimisticUpdate(
    unarchiveProjectOptimistic
  )
  const query = search.trim().toLowerCase()
  const shown = query
    ? results.filter((project) => project.name.toLowerCase().includes(query))
    : results
  const selectedShown = shown.filter((project) => selected.has(project._id))

  function toggle(id: Id<"projects">) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function restoreSelected() {
    const projects = selectedShown
    setSelected(new Set())
    void Promise.all(
      projects.map((project) => unarchive({ projectId: project._id }))
    )
      .then(() =>
        toast.success(
          projects.length === 1
            ? `Unarchived ${projects[0].name}.`
            : `Unarchived ${projects.length} projects.`
        )
      )
      .catch((error) =>
        toast.error(messageFromError(error, "Could not unarchive a project."))
      )
  }

  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
      <div className="grid gap-1">
        <h1 className="font-heading text-lg font-medium">Archived projects</h1>
        <p className="text-sm text-muted-foreground">
          Unarchive a project to bring it back, or permanently delete it here.
        </p>
      </div>
      {status === "LoadingFirstPage" ? (
        <DashboardSkeleton />
      ) : results.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Search archived projects"
              className="max-w-xs"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search archived projects"
              value={search}
            />
            {selectedShown.length > 0 ? (
              <>
                <Button onClick={restoreSelected} size="sm">
                  <ArchiveRestore /> Unarchive {selectedShown.length}
                </Button>
                <Button
                  onClick={() => setSelected(new Set())}
                  size="sm"
                  variant="ghost"
                >
                  Clear
                </Button>
              </>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No loaded archived project matches “{search.trim()}”.
            </p>
          ) : (
            <div className="grid gap-0 divide-y divide-border rounded-lg border">
              {shown.map((project) => (
                <ArchivedRow
                  key={project._id}
                  onToggle={() => toggle(project._id)}
                  project={project}
                  selected={selected.has(project._id)}
                />
              ))}
            </div>
          )}
          {status === "CanLoadMore" || status === "LoadingMore" ? (
            <div className="grid place-items-center pt-1">
              <Button
                data-testid="load-more-archived"
                disabled={status === "LoadingMore"}
                onClick={() => loadMore(PAGE_SIZE)}
                size="sm"
                variant="outline"
              >
                {status === "LoadingMore" ? "Loading…" : "Load more"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}

function UnarchiveButton({ id, name }: { id: Id<"projects">; name: string }) {
  const unarchive = useMutation(api.projects.unarchive).withOptimisticUpdate(
    unarchiveProjectOptimistic
  )

  function onUnarchive() {
    void unarchive({ projectId: id })
      .then(() => toast.success(`Unarchived ${name}.`))
      .catch((error) =>
        toast.error(messageFromError(error, "Could not unarchive the project."))
      )
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-label="Unarchive project"
          data-testid="unarchive-project-trigger"
          onClick={onUnarchive}
          size="icon-sm"
          variant="ghost"
        >
          <ArchiveRestore />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Unarchive</TooltipContent>
    </Tooltip>
  )
}

function ArchivedRow({
  project,
  selected,
  onToggle,
}: {
  project: ArchivedProject
  selected: boolean
  onToggle: () => void
}) {
  const counts = [
    { label: "Todo", value: project.todoCount },
    { label: "Doing", value: project.inProgressCount },
    { label: "Done", value: project.doneCount },
  ]

  return (
    <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Checkbox
          aria-label={`Select ${project.name}`}
          checked={selected}
          onCheckedChange={onToggle}
        />
        <ProjectIcon
          className={cn("size-4 shrink-0", getProjectColorText(project.color))}
          name={project.icon}
        />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {project.name}
        </span>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          {counts.map((count) => (
            <span key={count.label} className="whitespace-nowrap">
              <span className="font-medium text-foreground">{count.value}</span>{" "}
              {count.label}
            </span>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <UnarchiveButton id={project._id} name={project.name} />
        <DeleteProjectDialog
          id={project._id}
          name={project.name}
          trigger={
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogTrigger asChild>
                  <Button
                    aria-label="Delete project"
                    data-testid="delete-project-trigger"
                    size="icon-sm"
                    variant="destructive"
                  >
                    <Trash2 />
                  </Button>
                </DialogTrigger>
              </TooltipTrigger>
              <TooltipContent>Delete permanently</TooltipContent>
            </Tooltip>
          }
        />
      </div>
    </div>
  )
}

function EmptyState() {
  return (
    <Card className="items-center justify-center gap-3 border border-dashed py-12 text-center shadow-none ring-0">
      <CardContent className="flex flex-col items-center gap-3">
        <div className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
          <Inbox className="size-5" />
        </div>
        <div className="space-y-1">
          <p className="font-medium">No archived projects</p>
          <p className="text-sm text-muted-foreground">
            Archive a project from its menu to tuck it away here.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
