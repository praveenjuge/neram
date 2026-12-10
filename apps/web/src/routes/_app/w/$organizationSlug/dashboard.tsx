import { useQuery } from "convex-helpers/react/cache"
import type { FunctionReturnType } from "convex/server"
import { Archive, FolderPlus, MoreHorizontal, UserPlus } from "lucide-react"

import { createFileRoute, Link } from "@tanstack/react-router"
import { api } from "@neram/convex/api"
import { ProjectActions } from "@/components/project-actions"
import { NewProjectDialog } from "@/components/project-dialogs"
import { useProjectPrefetch } from "@/lib/prefetch"
import { getProjectColorText } from "@/lib/project-colors"
import { ProjectIcon } from "@/lib/project-icons"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DialogTrigger } from "@/components/ui/dialog"
import { DashboardSkeleton } from "@/components/route-skeleton"

export const Route = createFileRoute("/_app/w/$organizationSlug/dashboard")({
  head: () => ({ meta: [{ title: "Projects — Neram" }] }),
  component: DashboardPage,
})

type DashboardProject = FunctionReturnType<typeof api.projects.list>[number]

function DashboardPage() {
  // The list already arrives ordered by most recently updated first, so the
  // freshest projects surface at the top with no client-side grouping.
  const projects = useQuery(api.projects.list)
  const organization = useQuery(api.organizations.current)
  const { organizationSlug } = Route.useParams()
  const isAdmin = organization?.membership.role === "org:admin"

  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-lg font-medium">Projects</h1>
        {projects?.length ? (
          <NewProjectDialog
            trigger={
              <DialogTrigger asChild>
                <Button data-testid="new-project-trigger">
                  <FolderPlus /> New project
                </Button>
              </DialogTrigger>
            }
          />
        ) : null}
      </div>
      {projects === undefined ? (
        <DashboardSkeleton />
      ) : projects.length === 0 ? (
        <GetStarted isAdmin={isAdmin} organizationSlug={organizationSlug} />
      ) : (
        <div
          className="grid gap-0 divide-y divide-border rounded-lg border"
          data-testid="dashboard-project-list"
        >
          {projects.map((project) => (
            <ProjectRow
              key={project._id}
              organizationSlug={organizationSlug}
              project={project}
            />
          ))}
        </div>
      )}
      <Link
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground"
        params={{ organizationSlug }}
        to="/w/$organizationSlug/archived"
      >
        <Archive className="size-4" /> Archived projects
      </Link>
    </section>
  )
}

function ProjectRow({
  project,
  organizationSlug,
}: {
  project: DashboardProject
  organizationSlug: string
}) {
  const prefetch = useProjectPrefetch()
  const counts = [
    { label: "Todo", value: project.todoCount },
    { label: "Doing", value: project.inProgressCount },
  ]

  return (
    <div className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50">
      <Link
        className="flex min-w-0 flex-1 items-center gap-3"
        data-testid="project-card"
        to="/w/$organizationSlug/projects/$projectId"
        params={{ organizationSlug, projectId: project._id }}
        onFocus={() => prefetch(project._id)}
        onMouseEnter={() => prefetch(project._id)}
      >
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
      </Link>
      <ProjectActions
        align="end"
        project={project}
        trigger={
          <Button
            aria-label={`${project.name} actions`}
            data-testid="project-actions-trigger"
            size="icon-sm"
            variant="ghost"
          >
            <MoreHorizontal />
          </Button>
        }
      />
    </div>
  )
}

/** A new workspace's first steps: a project, then the people. */
function GetStarted({
  isAdmin,
  organizationSlug,
}: {
  isAdmin: boolean
  organizationSlug: string
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <NewProjectDialog
        trigger={
          <DialogTrigger asChild>
            <button
              className="grid gap-1 rounded-lg border p-5 text-left transition hover:bg-muted/50"
              data-testid="new-project-trigger"
              type="button"
            >
              <FolderPlus className="mb-2 size-5 text-muted-foreground" />
              <span className="font-medium">Create a project</span>
              <span className="text-sm text-muted-foreground">
                A project holds a board of tasks.
              </span>
            </button>
          </DialogTrigger>
        }
      />
      {isAdmin ? (
        <Link
          className="grid gap-1 rounded-lg border p-5 transition hover:bg-muted/50"
          params={{ organizationSlug }}
          to="/w/$organizationSlug/settings"
        >
          <UserPlus className="mb-2 size-5 text-muted-foreground" />
          <span className="font-medium">Invite people</span>
          <span className="text-sm text-muted-foreground">
            Everyone in the workspace sees every project.
          </span>
        </Link>
      ) : null}
    </div>
  )
}
