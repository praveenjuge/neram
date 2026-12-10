import { useNavigate, useParams } from "@tanstack/react-router"
import {
  Activity,
  Archive,
  ArrowRightLeft,
  CornerDownLeft,
  FolderPlus,
  Keyboard,
  ListTodo,
  type VadivamIcon,
  IterationCcw,
  Moon,
  Plus,
  Search,
  Settings,
  SquareCheck,
} from "vadivam-react"
import { useTheme } from "next-themes"
import {
  lazy,
  type ReactNode,
  Suspense,
  useMemo,
  useRef,
  useState,
} from "react"

import { api } from "@neram/convex/api"
import type { Id } from "@neram/convex/data-model"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { ProjectIcon } from "@/lib/project-icons"
import { getProjectColorText } from "@/lib/project-colors"
import { useQuery } from "@/lib/query"
import { cn } from "@/lib/utils"
import { workspaceHref } from "@/lib/workspace"

const NewProjectDialog = lazy(() =>
  import("@/components/project-dialogs/new-project-dialog").then((mod) => ({
    default: mod.NewProjectDialog,
  }))
)

type Command = {
  id: string
  group: string
  label: string
  hint?: string
  icon: VadivamIcon | ((props: { className?: string }) => ReactNode)
  keywords?: string
  run: () => void
}

/** Opens the new task dialog that the app shell owns. */
export function requestNewTask() {
  window.dispatchEvent(new Event("neram:new-task"))
}

/** Opens the keyboard shortcuts sheet that the app shell owns. */
export function requestShortcuts() {
  window.dispatchEvent(new Event("neram:shortcuts"))
}

function matches(command: Command, query: string) {
  if (!query) return true
  const haystack =
    `${command.label} ${command.group} ${command.keywords ?? ""}`.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}

/**
 * ⌘K: jump to any page, project, task or workspace, or run an action, by
 * typing a few letters.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const slug = useParams({ strict: false }).organizationSlug ?? ""
  const { resolvedTheme, setTheme } = useTheme()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const [newProject, setNewProject] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const projects = useQuery(api.projects.names, open ? {} : "skip")
  const workspaces = useQuery(api.workspaces.listMine, open ? {} : "skip")
  // Task search reads every task, so it only runs once something is typed.
  const searching = open && query.trim().length >= 2
  const tasks = useQuery(
    api.tasks.listAll,
    searching ? { assignedToMe: false } : "skip"
  )

  function close() {
    onOpenChange(false)
    setQuery("")
    setActive(0)
  }

  function go(path: string) {
    close()
    void navigate({ href: workspaceHref(slug, path) })
  }

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      {
        id: "new-task",
        group: "Actions",
        label: "New task",
        hint: "C",
        icon: Plus,
        keywords: "create add",
        run: () => {
          close()
          requestNewTask()
        },
      },
      {
        id: "new-project",
        group: "Actions",
        label: "New project",
        icon: FolderPlus,
        keywords: "create add",
        run: () => {
          close()
          setNewProject(true)
        },
      },
      {
        id: "theme",
        group: "Actions",
        label: resolvedTheme === "dark" ? "Use light theme" : "Use dark theme",
        icon: Moon,
        keywords: "dark light mode appearance",
        run: () => {
          close()
          setTheme(resolvedTheme === "dark" ? "light" : "dark")
        },
      },
      {
        id: "shortcuts",
        group: "Actions",
        label: "Keyboard shortcuts",
        hint: "?",
        icon: Keyboard,
        keywords: "help keys",
        run: () => {
          close()
          requestShortcuts()
        },
      },
      {
        id: "go-sprint",
        group: "Go to",
        label: "Sprint",
        icon: IterationCcw,
        keywords: "focus",
        run: () => go("/sprints"),
      },
      {
        id: "go-tasks",
        group: "Go to",
        label: "Tasks",
        icon: ListTodo,
        keywords: "my tasks assigned",
        run: () => go("/tasks"),
      },
      {
        id: "go-activity",
        group: "Go to",
        label: "Activity",
        icon: Activity,
        keywords: "history log",
        run: () => go("/activity"),
      },
      {
        id: "go-archived",
        group: "Go to",
        label: "Archived projects",
        icon: Archive,
        run: () => go("/archived"),
      },
      {
        id: "go-settings",
        group: "Go to",
        label: "Settings",
        icon: Settings,
        keywords: "members invite workspace",
        run: () => go("/settings"),
      },
    ]
    for (const project of projects ?? []) {
      list.push({
        id: `project-${project._id}`,
        group: "Projects",
        label: project.name,
        icon: ({ className }: { className?: string }) => (
          <ProjectIcon
            className={cn(className, getProjectColorText(project.color))}
            name={project.icon}
          />
        ),
        run: () => go(`/projects/${project._id}`),
      })
    }
    for (const workspace of workspaces ?? []) {
      if (workspace.slug === slug) continue
      list.push({
        id: `workspace-${workspace.organizationId}`,
        group: "Workspaces",
        label: `Switch to ${workspace.name}`,
        icon: ArrowRightLeft,
        run: () => {
          close()
          void navigate({ href: workspaceHref(workspace.slug, "/sprints") })
        },
      })
    }
    for (const task of searching ? (tasks ?? []).slice(0, 200) : []) {
      list.push({
        id: `task-${task._id}`,
        group: "Tasks",
        label: task.title,
        hint: task.projectName,
        icon: SquareCheck,
        keywords: task.projectName,
        run: () => {
          close()
          void navigate({
            to: "/w/$organizationSlug/projects/$projectId",
            params: {
              organizationSlug: slug,
              projectId: task.projectId as Id<"projects">,
            },
            search: { task: task._id },
          })
        },
      })
    }
    return list
    // close/go are stable enough for a list rebuilt on each open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, workspaces, tasks, searching, slug, resolvedTheme])

  const visible = useMemo(() => {
    const q = query.trim()
    const found = commands.filter((command) => matches(command, q))
    return found.slice(0, 60)
  }, [commands, query])
  const current = Math.min(active, Math.max(0, visible.length - 1))

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || (event.ctrlKey && event.key === "n")) {
      event.preventDefault()
      setActive((current + 1) % Math.max(1, visible.length))
    } else if (
      event.key === "ArrowUp" ||
      (event.ctrlKey && event.key === "p")
    ) {
      event.preventDefault()
      setActive((current - 1 + visible.length) % Math.max(1, visible.length))
    } else if (event.key === "Enter") {
      event.preventDefault()
      visible[current]?.run()
    }
  }

  let lastGroup = ""
  return (
    <>
      <Dialog
        onOpenChange={(next) => (next ? onOpenChange(true) : close())}
        open={open}
      >
        <DialogContent
          className="top-[20%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">Command menu</DialogTitle>
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              aria-activedescendant={
                visible[current] ? `command-${visible[current].id}` : undefined
              }
              aria-controls="command-list"
              aria-label="Search commands, projects and tasks"
              autoFocus
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              onChange={(event) => {
                setQuery(event.target.value)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
              placeholder="Search or jump to…"
              role="combobox"
              aria-expanded
              value={query}
            />
          </div>
          <div
            className="max-h-80 overflow-y-auto p-1.5"
            id="command-list"
            ref={listRef}
            role="listbox"
          >
            {visible.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                {searching && tasks === undefined
                  ? "Searching tasks…"
                  : "Nothing matches."}
              </p>
            ) : (
              visible.map((command, index) => {
                const heading =
                  command.group !== lastGroup ? command.group : null
                lastGroup = command.group
                const Icon = command.icon
                return (
                  <div key={command.id}>
                    {heading ? (
                      <div className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                        {heading}
                      </div>
                    ) : null}
                    <div
                      aria-selected={index === current}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm",
                        index === current && "bg-muted"
                      )}
                      id={`command-${command.id}`}
                      onClick={() => command.run()}
                      onMouseMove={() => setActive(index)}
                      ref={(node) => {
                        if (node && index === current)
                          node.scrollIntoView({ block: "nearest" })
                      }}
                      role="option"
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">
                        {command.label}
                      </span>
                      {command.hint ? (
                        <span className="max-w-40 shrink-0 truncate text-xs text-muted-foreground">
                          {command.hint}
                        </span>
                      ) : null}
                      {index === current ? (
                        <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : null}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
      {newProject ? (
        <Suspense fallback={null}>
          <NewProjectDialog onOpenChange={setNewProject} open />
        </Suspense>
      ) : null}
    </>
  )
}

const SHORTCUTS = [
  { keys: ["⌘", "K"], label: "Search and jump anywhere" },
  { keys: ["C"], label: "New task" },
  { keys: ["?"], label: "Show these shortcuts" },
  { keys: ["Esc"], label: "Close a dialog or menu" },
  { keys: ["Enter"], label: "Save a title or subtask" },
]

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-sm">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <ul className="grid gap-2 text-sm">
          {SHORTCUTS.map((shortcut) => (
            <li
              className="flex items-center justify-between gap-3"
              key={shortcut.label}
            >
              <span className="text-muted-foreground">{shortcut.label}</span>
              <span className="flex gap-1">
                {shortcut.keys.map((key) => (
                  <kbd
                    className="min-w-6 rounded-md border bg-muted px-1.5 py-0.5 text-center font-sans text-xs"
                    key={key}
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
