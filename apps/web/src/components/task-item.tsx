import { CalendarClock } from "vadivam-react"

import { formatDueDate } from "@/lib/dates"
import { getProjectColorText } from "@/lib/project-colors"
import { ProjectIcon } from "@/lib/project-icons"
import { cn } from "@/lib/utils"
import { UserAvatar } from "@/components/user-avatar"

import {
  statusMeta,
  type Status,
} from "@/components/project-board/board-shared"

/**
 * A task as shown on board cards. The title wraps (board columns are narrow),
 * and the details sit on a second line under it: due date → project (only
 * when `project` is given, i.e. outside a single-project view) → assignee
 * avatar (only when assigned).
 */
export function TaskItem({
  status,
  title,
  dueDate,
  assigneeName,
  project,
  className,
}: {
  status: Status
  title: string
  dueDate?: string
  assigneeName?: string | null
  /** Pass to show the project chip when the task isn't already in a project view. */
  project?: { name: string; icon?: string; color?: string }
  className?: string
}) {
  const meta = statusMeta[status]
  const StatusIcon = meta.icon
  const hasDetails = Boolean(dueDate || project || assigneeName)
  return (
    <div className={cn("grid w-full gap-1.5", className)}>
      <div className="flex items-start gap-2.5">
        <StatusIcon
          aria-label={meta.label}
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <span className="line-clamp-3 min-w-0 flex-1 text-sm font-medium break-words">
          {title}
        </span>
      </div>
      {hasDetails ? (
        <div className="flex min-w-0 items-center gap-2.5 pl-6.5 text-xs text-muted-foreground">
          {dueDate ? (
            <span className="flex shrink-0 items-center gap-1">
              <CalendarClock className="size-3.5" />
              {formatDueDate(dueDate)}
            </span>
          ) : null}
          {project ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <ProjectIcon
                className={cn(
                  "size-3.5 shrink-0",
                  getProjectColorText(project.color)
                )}
                name={project.icon}
              />
              <span className="truncate">{project.name}</span>
            </span>
          ) : null}
          {assigneeName ? (
            <UserAvatar
              className="ml-auto size-5 shrink-0"
              name={assigneeName}
              title={`Assigned to ${assigneeName}`}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
