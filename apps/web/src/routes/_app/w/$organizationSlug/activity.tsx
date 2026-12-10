import { usePaginatedQuery, useQuery } from "@/lib/query"
import type { FunctionReturnType } from "convex/server"
import {
  ArrowRight,
  AtSign,
  CalendarClock,
  RotateCcwClock as History,
  LogOut,
  Pencil,
  Play,
  Plus,
  Reply,
  RotateCcw,
  Square,
  Trash as Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  type VadivamIcon,
} from "vadivam-react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { type ReactNode, useState } from "react"

import { api } from "@neram/convex/api"
import {
  statusMeta,
  type Status,
} from "@/components/project-board/board-shared"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ActivitySkeleton } from "@/components/route-skeleton"
import { getProjectColorText } from "@/lib/project-colors"
import { ProjectIcon } from "@/lib/project-icons"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/w/$organizationSlug/activity")({
  head: () => ({ meta: [{ title: "Activity — Neram" }] }),
  component: ActivityPage,
})

type ActivityItem = FunctionReturnType<typeof api.activity.list>["page"][number]

const typeIcon: Partial<Record<ActivityItem["type"], VadivamIcon>> = {
  "task.created": Plus,
  "task.moved": ArrowRight,
  "task.assigned": UserCheck,
  "task.deleted": Trash2,
  "project.updated": Pencil,
  "member.joined": UserPlus,
  "member.left": LogOut,
  "member.removed": UserMinus,
  "comment.mentioned": AtSign,
  "comment.replied": Reply,
  "sprint.started": Play,
  "sprint.ended": Square,
  "sprint.duration_changed": CalendarClock,
  "sprint.rolled_over": RotateCcw,
  "sprint.early_closed": RotateCcw,
  "sprint.cadence_changed": CalendarClock,
}

/** Moves show the status they landed in, so Done reads as done. */
function iconFor(item: ActivityItem): VadivamIcon {
  if (item.type === "task.moved") {
    const status = statusMeta[item.toStatus as Status]
    if (status) return status.icon
  }
  return typeIcon[item.type] ?? History
}

const Strong = ({ children }: { children: ReactNode }) => (
  <span className="font-medium text-foreground">{children}</span>
)

/** What the actor did, with the task and status picked out. */
function describe(item: ActivityItem): ReactNode {
  const task = item.taskTitle ? <Strong>{item.taskTitle}</Strong> : "a task"
  const sprint = `Sprint ${item.sprintNumber ?? ""}`.trim()
  switch (item.type) {
    case "task.created":
      return <>added {task}</>
    case "task.moved":
      return (
        <>
          moved {task} to{" "}
          {statusMeta[item.toStatus as Status]?.label ?? "another column"}
        </>
      )
    case "task.assigned":
      return (
        <>
          assigned {task} to {item.assigneeName ?? "someone"}
        </>
      )
    case "task.deleted":
      return <>deleted {task}</>
    case "project.updated":
      return "updated the project"
    case "member.joined":
      return "joined the workspace"
    case "member.left":
      return "left the workspace"
    case "member.removed":
      return "was removed from the workspace"
    case "comment.mentioned":
      return <>mentioned you on {task}</>
    case "comment.replied":
      return <>replied to you on {task}</>
    case "sprint.started":
      return <>started {sprint}</>
    case "sprint.ended":
      return <>ended {sprint}</>
    case "sprint.duration_changed":
      return "changed the default Sprint length"
    case "sprint.rolled_over":
      return <>rolled over {sprint}</>
    case "sprint.early_closed":
      return <>closed {sprint} early</>
    case "sprint.cadence_changed":
      return "changed the Sprint cadence"
    default:
      return "made a change"
  }
}

const dayKey = (timestamp: number) => new Date(timestamp).toDateString()

/** "Today", "Yesterday", then "Dec 3" (with the year once it differs). */
function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return "Today"
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday"
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  })
}

/** "Just now", "5m ago", "3h ago" for the last day, then the clock time. */
function timeLabel(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp)
  if (diff < 60_000) return "Just now"
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
}

function ActivityPage() {
  const { organizationSlug } = Route.useParams()
  const me = useQuery(api.users.me)
  const projects = useQuery(api.projects.names)
  const { results, status, loadMore } = usePaginatedQuery(
    api.activity.list,
    {},
    { initialNumItems: 30 }
  )
  const projectById = new Map(
    (projects ?? []).map((project) => [project._id as string, project])
  )
  const [onlyMine, setOnlyMine] = useState(false)
  const [projectFilter, setProjectFilter] = useState<string | null>(null)
  // Projects that appear in what's loaded, most active first.
  const activeProjects = [
    ...new Set(
      results.flatMap((item) => (item.projectId ? [item.projectId] : []))
    ),
  ]
    .map((id) => projectById.get(id))
    .filter((project) => project !== undefined)
    .slice(0, 8)
  const shown = results.filter(
    (item) =>
      (!onlyMine || (me && item.actorUserId === me.userKey)) &&
      (!projectFilter || item.projectId === projectFilter)
  )

  // Consecutive rows from the same day share a heading and a timeline.
  const days: { key: string; items: ActivityItem[] }[] = []
  for (const item of shown) {
    const key = dayKey(item.createdAt)
    const last = days.at(-1)
    if (last?.key === key) last.items.push(item)
    else days.push({ key, items: [item] })
  }

  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,48rem)] gap-5 p-5">
      <h1 className="font-heading text-lg font-medium">Activity</h1>
      {results.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <FilterChip active={!onlyMine} onClick={() => setOnlyMine(false)}>
            Everyone
          </FilterChip>
          <FilterChip active={onlyMine} onClick={() => setOnlyMine(true)}>
            Only me
          </FilterChip>
          {activeProjects.length > 1 ? (
            <>
              <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
              {activeProjects.map((project) => (
                <FilterChip
                  active={projectFilter === project._id}
                  key={project._id}
                  onClick={() =>
                    setProjectFilter((current) =>
                      current === project._id ? null : project._id
                    )
                  }
                >
                  <ProjectIcon
                    className={cn(
                      "size-3.5",
                      getProjectColorText(project.color)
                    )}
                    name={project.icon}
                  />
                  {project.name}
                </FilterChip>
              ))}
            </>
          ) : null}
        </div>
      ) : null}
      {status === "LoadingFirstPage" ? (
        <ActivitySkeleton />
      ) : results.length === 0 ? (
        <EmptyState />
      ) : shown.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nothing matches in the loaded activity.
        </p>
      ) : (
        <div className="grid gap-6">
          {days.map((day) => (
            <section className="grid gap-2" key={day.key}>
              <h2 className="text-xs font-medium text-muted-foreground">
                {dayLabel(day.items[0].createdAt)}
              </h2>
              <ol className="relative">
                {/* The timeline runs through the icon centres. */}
                <span
                  aria-hidden
                  className="absolute top-4 bottom-4 left-3 w-px bg-border"
                />
                {day.items.map((item) => {
                  const actor =
                    me && item.actorUserId === me.userKey
                      ? "You"
                      : item.actorName
                  const Icon = iconFor(item)
                  const project = item.projectId
                    ? projectById.get(item.projectId)
                    : undefined
                  const taskId = "taskId" in item ? item.taskId : undefined
                  const commentId =
                    "commentId" in item ? item.commentId : undefined
                  const commentExcerpt =
                    "commentExcerpt" in item ? item.commentExcerpt : undefined
                  const context = item.projectName
                    ? item.projectName
                    : item.sprintNumber
                      ? `Sprint ${item.sprintNumber}`
                      : "Workspace"
                  const row = (
                    <div
                      className={cn(
                        "flex items-start gap-3 rounded-lg py-2 pr-2",
                        taskId && "transition-colors hover:bg-muted/40"
                      )}
                    >
                      <span className="relative grid size-6 shrink-0 place-items-center rounded-full border bg-background text-muted-foreground">
                        <Icon className="size-3" />
                      </span>
                      <div className="min-w-0 flex-1 space-y-1 pt-0.5">
                        <p className="text-sm text-muted-foreground">
                          <Strong>{actor}</Strong> {describe(item)}
                        </p>
                        {commentExcerpt ? (
                          <p className="line-clamp-2 border-l-2 pl-2 text-sm text-muted-foreground">
                            {commentExcerpt}
                          </p>
                        ) : null}
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          {project ? (
                            <ProjectIcon
                              className={cn(
                                "size-3.5 shrink-0",
                                getProjectColorText(project.color)
                              )}
                              name={project.icon}
                            />
                          ) : null}
                          <span className="truncate">{context}</span>
                          <span aria-hidden>·</span>
                          <time
                            className="shrink-0"
                            dateTime={new Date(item.createdAt).toISOString()}
                            title={new Date(item.createdAt).toLocaleString()}
                          >
                            {timeLabel(item.createdAt)}
                          </time>
                        </p>
                      </div>
                    </div>
                  )
                  return (
                    <li key={item._id}>
                      {taskId && item.projectId ? (
                        <Link
                          params={{
                            organizationSlug,
                            projectId: item.projectId,
                          }}
                          search={{
                            task: taskId,
                            comment: commentId ?? undefined,
                          }}
                          to="/w/$organizationSlug/projects/$projectId"
                        >
                          {row}
                        </Link>
                      ) : (
                        row
                      )}
                    </li>
                  )
                })}
              </ol>
            </section>
          ))}
          {status === "CanLoadMore" || status === "LoadingMore" ? (
            <div className="grid place-items-center">
              <Button
                data-testid="load-more-activity"
                disabled={status === "LoadingMore"}
                onClick={() => loadMore(30)}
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

function EmptyState() {
  return (
    <Card className="items-center justify-center gap-3 border border-dashed py-12 text-center shadow-none ring-0">
      <CardContent className="flex flex-col items-center gap-3">
        <div className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">
          <History className="size-5" />
        </div>
        <div className="space-y-1">
          <p className="font-medium">No activity yet</p>
          <p className="text-sm text-muted-foreground">
            Actions across this workspace will show up here.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors",
        active
          ? "border-foreground/20 bg-foreground/5 text-foreground"
          : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  )
}
