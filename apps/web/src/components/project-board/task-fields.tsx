import { useQuery } from "@/lib/query"
import { CalendarIcon, UserRound, X } from "vadivam-react"
import type { ComponentProps, ReactNode } from "react"
import { useState } from "react"

import { api } from "@neram/convex/api"
import type { Id } from "@neram/convex/data-model"
import {
  calendarDaysBetween,
  dueDateFromToday,
  formatDate,
  formatMonthDay,
  parseDueDate,
} from "@/lib/dates"
import { getProjectColorText } from "@/lib/project-colors"
import { ProjectIcon } from "@/lib/project-icons"
import { useOrganizationMembers } from "@/lib/use-organization-members"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { UserAvatar } from "@/components/user-avatar"
import { XIcon } from "vadivam-react"

import { columns, type Status } from "./board-shared"

/*
 * The building blocks of the one task dialog. Creating a task and opening an
 * existing one render the same `TaskSheet` with the same fields, so the two
 * look and behave alike; only the footer differs.
 */

// Radix Select items can't use an empty-string value, so "no one" gets its own
// sentinel that callers translate back to "no assignee".
export const UNASSIGNED = "unassigned"

/** A quiet, compact property pill: no fill until hovered or open. */
const chip =
  "inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-border/70 bg-transparent px-2 text-[13px] font-normal text-foreground shadow-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-expanded:bg-muted data-placeholder:text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5"

// SelectTrigger always appends a chevron; the pills read cleaner without it.
const selectChip = cn(
  chip,
  "w-auto py-0 data-[size=default]:h-7 *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:truncate [&>svg:last-child]:hidden"
)

/**
 * The shared layout: a slim header (project + actions + close), a plain
 * title and description, one row of property pills, optional body sections
 * (subtasks, comments), and a footer. Scrolls inside the dialog so the header
 * and footer stay put.
 */
export function TaskSheet({
  className,
  project,
  actions,
  title,
  description,
  properties,
  children,
  footer,
}: {
  className?: string
  project: ReactNode
  actions?: ReactNode
  title: ReactNode
  description: ReactNode
  properties: ReactNode
  children?: ReactNode
  footer: ReactNode
}) {
  return (
    <div
      className={cn(
        "flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col",
        className
      )}
    >
      <header className="flex items-center gap-1 px-4 pt-3 sm:px-5">
        <div className="min-w-0 flex-1">{project}</div>
        {actions}
        <DialogClose asChild>
          <Button
            aria-label="Close"
            className="text-muted-foreground"
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </DialogClose>
      </header>
      <div className="grid min-h-0 flex-1 content-start gap-1 overflow-y-auto px-4 pt-2 pb-4 sm:px-5">
        {title}
        {description}
        <div className="flex flex-wrap items-center gap-1.5 pt-2">
          {properties}
        </div>
        {children ? (
          <div className="mt-4 grid gap-6 border-t pt-4">{children}</div>
        ) : null}
      </div>
      <footer className="flex min-h-12 items-center gap-2 border-t px-4 py-2.5 sm:px-5">
        {footer}
      </footer>
    </div>
  )
}

/** The big, borderless title. Wraps onto more lines instead of scrolling. */
export function TaskTitleInput({
  className,
  ...props
}: ComponentProps<"textarea">) {
  return (
    <textarea
      aria-label="Task title"
      className={cn(
        "field-sizing-content w-full resize-none bg-transparent text-lg leading-snug font-medium tracking-tight outline-none placeholder:text-muted-foreground/60",
        className
      )}
      maxLength={120}
      placeholder="Task title"
      rows={1}
      {...props}
    />
  )
}

/** The borderless description that grows with its text. */
export function TaskDescriptionInput({
  className,
  ...props
}: ComponentProps<"textarea">) {
  return (
    <textarea
      aria-label="Task description"
      className={cn(
        "field-sizing-content min-h-12 w-full resize-none bg-transparent text-sm leading-relaxed text-foreground/90 outline-none placeholder:text-muted-foreground/70",
        className
      )}
      maxLength={2000}
      placeholder="Add a description…"
      rows={2}
      {...props}
    />
  )
}

/** A small uppercase label for body sections like Subtasks and Comments. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-xs font-medium text-muted-foreground">{children}</h3>
  )
}

export function StatusField({
  value,
  onChange,
}: {
  value: Status
  onChange: (status: Status) => void
}) {
  return (
    <Select onValueChange={(next) => onChange(next as Status)} value={value}>
      <SelectTrigger
        aria-label="Status"
        className={selectChip}
        data-testid="task-status-select"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {columns.map((column) => (
          <SelectItem key={column.key} value={column.key}>
            <column.icon /> {column.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * The project picker, styled as a breadcrumb in the dialog's header. Only
 * subscribes while `enabled`, so a closed dialog holds no query open.
 */
export function ProjectField({
  value,
  onChange,
  enabled = true,
}: {
  value?: Id<"projects">
  onChange: (projectId: Id<"projects">) => void
  enabled?: boolean
}) {
  const projects = useQuery(api.projects.names, enabled ? {} : "skip")
  return (
    <Select
      onValueChange={(next) => onChange(next as Id<"projects">)}
      value={value}
    >
      <SelectTrigger
        aria-label="Project"
        className={cn(
          selectChip,
          "-ml-2 border-transparent px-2 text-muted-foreground hover:text-foreground"
        )}
        data-testid="task-project-select"
      >
        <SelectValue placeholder="Inbox" />
      </SelectTrigger>
      <SelectContent>
        {projects?.map((project) => (
          <SelectItem
            data-testid="project-option"
            key={project._id}
            value={project._id}
          >
            <ProjectIcon
              className={getProjectColorText(project.color)}
              name={project.icon}
            />
            {project.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * Everyone in the active Organization plus "Unassigned". Reports the chosen
 * subject and its display name (null when cleared) so callers can show it
 * optimistically.
 */
export function AssigneeField({
  value,
  onChange,
  enabled = true,
}: {
  value: string
  onChange: (subject: string, name: string | null) => void
  enabled?: boolean
}) {
  const { members } = useOrganizationMembers(enabled)
  const me = useQuery(api.users.me, enabled ? {} : "skip")
  return (
    <Select
      onValueChange={(next) => {
        if (next === UNASSIGNED) {
          onChange(UNASSIGNED, null)
          return
        }
        const member = members.find((candidate) => candidate.userId === next)
        onChange(next, member?.displayName ?? null)
      }}
      value={value}
    >
      <SelectTrigger
        aria-label="Assignee"
        className={cn(
          selectChip,
          "max-w-56",
          value === UNASSIGNED && "text-muted-foreground"
        )}
        data-testid="task-assignee-select"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem data-testid="assignee-option-unassigned" value={UNASSIGNED}>
          <UserRound className="text-muted-foreground" /> Unassigned
        </SelectItem>
        {members.map((member) => (
          <SelectItem
            data-testid="assignee-option"
            key={member.userId}
            value={member.userId}
          >
            <UserAvatar
              className="size-4 text-[8px]"
              name={member.displayName}
            />
            <span className="truncate">
              {member.displayName}
              {member.userId === me?.userKey ? " (you)" : ""}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function daysUntilNextMonday() {
  const day = new Date().getDay()
  return (8 - day) % 7 || 7
}

const QUICK_PICKS = [
  { label: "Today", days: () => 0 },
  { label: "Tomorrow", days: () => 1 },
  { label: "Next Monday", days: daysUntilNextMonday },
  { label: "In a week", days: () => 7 },
]

/** "Today", "Tomorrow", "Mar 4" this year, or "Mar 4, 2027". */
function dueLabel(date: Date) {
  const days = calendarDaysBetween(new Date(), date)
  if (days === 0) return "Today"
  if (days === 1) return "Tomorrow"
  if (days === -1) return "Yesterday"
  return date.getFullYear() === new Date().getFullYear()
    ? formatMonthDay(date)
    : formatDate(date)
}

/**
 * An optional due date: a few quick picks plus the browser's own date input.
 * `value` is the stored `yyyy-MM-dd` string, empty when unset.
 */
export function DueDateField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const selected = parseDueDate(value)
  // Overdue is measured against today, so reading the clock here is intended.
  // oxlint-disable-next-line react/purity
  const overdue = selected && calendarDaysBetween(new Date(), selected) < 0

  function pick(next: string) {
    onChange(next)
    setOpen(false)
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <button
          aria-label="Due date"
          className={cn(
            chip,
            !selected && "text-muted-foreground",
            overdue && "text-destructive"
          )}
          data-testid="task-due-date-input"
          type="button"
        >
          <CalendarIcon />
          <span className="truncate">
            {selected ? dueLabel(selected) : "Due date"}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="grid w-56 gap-0.5 p-1.5">
        {QUICK_PICKS.map((choice) => {
          const next = dueDateFromToday(choice.days())
          return (
            <Button
              className="h-8 justify-between font-normal"
              key={choice.label}
              onClick={() => pick(next)}
              size="sm"
              type="button"
              variant={next === value ? "secondary" : "ghost"}
            >
              {choice.label}
              <span className="text-xs text-muted-foreground">
                {formatMonthDay(parseDueDate(next) ?? new Date())}
              </span>
            </Button>
          )
        })}
        <label className="mt-1 grid gap-1 border-t px-2 pt-2 pb-1 text-xs text-muted-foreground">
          Other date
          <input
            aria-label="Pick a due date"
            className="h-8 rounded-lg border bg-transparent px-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
            onChange={(event) => {
              if (parseDueDate(event.target.value)) pick(event.target.value)
            }}
            type="date"
            value={value}
          />
        </label>
        {selected ? (
          <Button
            className="mt-1 h-8 justify-start font-normal text-muted-foreground"
            onClick={() => pick("")}
            size="sm"
            type="button"
            variant="ghost"
          >
            <X /> Clear date
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
