import { usePaginatedQuery } from "convex/react"
import { useQuery } from "convex-helpers/react/cache"
import type { FunctionReturnType } from "convex/server"
import { History } from "lucide-react"
import { createFileRoute, Link } from "@tanstack/react-router"

import { api } from "@neram/convex/api"
import { statusMeta } from "@/components/project-board/board-shared"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { ActivitySkeleton } from "@/components/route-skeleton"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_app/w/$organizationSlug/activity")({
  head: () => ({ meta: [{ title: "Activity — Neram" }] }),
  component: ActivityPage,
})

type ActivityItem = FunctionReturnType<typeof api.activity.list>["page"][number]

/** A short past-tense phrase describing what the actor did. */
function describe(item: ActivityItem): string {
  switch (item.type) {
    case "task.created":
      return `added ${item.taskTitle ?? "a task"}`
    case "task.moved":
      return `moved ${item.taskTitle ?? "a task"} to ${
        statusMeta[item.toStatus as keyof typeof statusMeta]?.label ??
        "another column"
      }`
    case "task.assigned": {
      const who = item.assigneeName ?? "someone"
      return `assigned ${item.taskTitle ?? "a task"} to ${who}`
    }
    case "task.deleted":
      return `deleted ${item.taskTitle ?? "a task"}`
    case "project.updated":
      return "updated the project"
    case "member.joined":
      return "joined"
    case "member.left":
      return "left"
    case "member.removed":
      return "was removed"
    case "comment.mentioned":
      return `mentioned you on ${item.taskTitle ?? "a task"}`
    case "comment.replied":
      return `replied to you on ${item.taskTitle ?? "a task"}`
    case "sprint.started":
      return `started Sprint ${item.sprintNumber ?? ""}`.trim()
    case "sprint.ended":
      return `ended Sprint ${item.sprintNumber ?? ""}`.trim()
    case "sprint.duration_changed":
      return "updated the default Sprint duration"
    case "sprint.rolled_over":
      return `rolled over Sprint ${item.sprintNumber ?? ""}`.trim()
    case "sprint.early_closed":
      return `closed Sprint ${item.sprintNumber ?? ""} early`.trim()
    case "sprint.cadence_changed":
      return "updated the Sprint cadence"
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

function timeLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
}

function activityContext(item: ActivityItem) {
  if (item.projectName) return item.projectName
  if ("sprintNumber" in item && item.sprintNumber) {
    return `Sprint ${item.sprintNumber}`
  }
  return "Workspace"
}

function ActivityPage() {
  const { organizationSlug } = Route.useParams()
  const me = useQuery(api.users.me)
  const { results, status, loadMore } = usePaginatedQuery(
    api.activity.list,
    {},
    { initialNumItems: 30 }
  )

  return (
    <section className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,48rem)] gap-5 p-5">
      <h1 className="font-heading text-lg font-medium">Activity</h1>
      {status === "LoadingFirstPage" ? (
        <ActivitySkeleton />
      ) : results.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-2">
          <ul>
            {results.map((item, index) => {
              const previous = results[index - 1]
              const newDay =
                !previous ||
                dayKey(previous.createdAt) !== dayKey(item.createdAt)
              const actor =
                me && item.actorUserId === me.userId ? "You" : item.actorName
              const taskId = "taskId" in item ? item.taskId : undefined
              const commentId = "commentId" in item ? item.commentId : undefined
              const commentExcerpt =
                "commentExcerpt" in item ? item.commentExcerpt : undefined
              const row = (
                <div
                  className={cn(
                    "-mx-2 flex items-start gap-3 rounded-lg px-2 py-2",
                    taskId && "transition-colors hover:bg-muted/40"
                  )}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm">
                      <span className="font-medium">{actor}</span>{" "}
                      {describe(item)}
                    </p>
                    {commentExcerpt ? (
                      <p className="line-clamp-1 text-sm text-muted-foreground">
                        “{commentExcerpt}”
                      </p>
                    ) : null}
                    <p className="truncate text-sm text-muted-foreground">
                      {activityContext(item)} · {timeLabel(item.createdAt)}
                    </p>
                  </div>
                </div>
              )
              return (
                <li key={item._id}>
                  {newDay ? (
                    <h2
                      className={cn(
                        "pb-1 text-xs font-medium text-muted-foreground",
                        index > 0 && "pt-5"
                      )}
                    >
                      {dayLabel(item.createdAt)}
                    </h2>
                  ) : null}
                  {taskId && item.projectId ? (
                    <Link
                      to="/w/$organizationSlug/projects/$projectId"
                      params={{ organizationSlug, projectId: item.projectId }}
                      search={{ task: taskId, comment: commentId ?? undefined }}
                    >
                      {row}
                    </Link>
                  ) : (
                    row
                  )}
                </li>
              )
            })}
          </ul>
          {status === "CanLoadMore" || status === "LoadingMore" ? (
            <div className="grid place-items-center pt-2">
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
