import { OrganizationSwitcher, RedirectToSignIn } from "@clerk/tanstack-react-start"
import { Link, useLocation, useParams } from "@tanstack/react-router"
import { useQuery } from "convex-helpers/react/cache"
import { Authenticated, AuthLoading, Unauthenticated } from "convex/react"
import type { FunctionReturnType } from "convex/server"
import {
  Activity,
  Archive,
  LayoutDashboard,
  ListTodo,
  IterationCcw,
  MoreHorizontal,
  Pencil,
  Plus,
} from "lucide-react"
import { lazy, type ReactNode, Suspense, useEffect, useState } from "react"

import { api } from "@neram/convex/api"
import { AppUserButton } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { NewProjectDialog } from "@/components/project-dialogs/new-project-dialog"
import { DialogTrigger } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Logo } from "@/components/logo"
import { useProjectPrefetch } from "@/lib/prefetch"
import { getProjectColorText } from "@/lib/project-colors"
import { ProjectIcon } from "@/lib/project-icons"
import { workspaceHref } from "@/lib/workspace"

// Dialogs (forms, calendars, pickers) split from sidebar initial bundle.
// Loaded on demand when user opens them. NewProjectDialog stays eager
// because its trigger is visible affordance (avoids CLS).
const NewTaskDialog = lazy(() =>
  import("@/components/project-board/new-task-dialog").then((mod) => ({
    default: mod.NewTaskDialog,
  }))
)
const ArchiveProjectDialog = lazy(() =>
  import("@/components/project-dialogs/archive-project-dialog").then(
    (mod) => ({ default: mod.ArchiveProjectDialog })
  )
)
const EditProjectDialog = lazy(() =>
  import("@/components/project-dialogs/edit-project-dialog").then((mod) => ({
    default: mod.EditProjectDialog,
  }))
)

type SidebarProject = FunctionReturnType<typeof api.projects.names>[number]

type DialogKind = "add" | "edit" | "archive"

export function Protected({
  children,
  redirectUrl = "/",
}: {
  children: ReactNode
  redirectUrl?: string
}) {
  return (
    <>
      <AuthLoading>
        <main className="grid min-h-svh place-items-center p-6">
          <Spinner className="size-6 text-muted-foreground" />
        </main>
      </AuthLoading>
      <Unauthenticated>
        <RedirectToSignIn signInForceRedirectUrl={redirectUrl} />
      </Unauthenticated>
      <Authenticated>{children}</Authenticated>
    </>
  )
}

/**
 * The "⋯" menu on each project row. The dropdown only chooses which dialog to
 * open; the dialogs are rendered as siblings (not nested in the menu) so they
 * survive the dropdown closing and don't inherit its pointer-events handling.
 */
function ProjectActions({ project }: { project: SidebarProject }) {
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const onOpenChange = (next: boolean) => {
    if (!next) setDialog(null)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction aria-label={`${project.name} actions`} showOnHover>
            <MoreHorizontal />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="right" sideOffset={8}>
          <DropdownMenuItem onSelect={() => setDialog("add")}>
            <Plus /> Add task
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            <Pencil /> Edit
          </DropdownMenuItem>
          {project.role === "org:admin" ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDialog("archive")}>
                <Archive /> Archive
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Suspense fallback={null}>
        {dialog === "add" ? (
          <NewTaskDialog
            onOpenChange={onOpenChange}
            open
            projectId={project._id}
          />
        ) : null}
        {dialog === "edit" ? (
          <EditProjectDialog
            color={project.color}
            icon={project.icon}
            id={project._id}
            name={project.name}
            onOpenChange={onOpenChange}
            open
            role={project.role}
          />
        ) : null}
        {dialog === "archive" && project.role === "org:admin" ? (
          <ArchiveProjectDialog
            id={project._id}
            name={project.name}
            onOpenChange={onOpenChange}
            open
          />
        ) : null}
      </Suspense>
    </>
  )
}

function ProjectMenuItem({
  project,
  isActive,
  organizationSlug,
}: {
  project: SidebarProject
  isActive: boolean
  organizationSlug: string
}) {
  const prefetch = useProjectPrefetch()
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} tooltip={project.name}>
        <Link
          to="/w/$organizationSlug/projects/$projectId"
          params={{ organizationSlug, projectId: project._id }}
          onFocus={() => prefetch(project._id)}
          onMouseEnter={() => prefetch(project._id)}
        >
          <ProjectIcon
            className={getProjectColorText(project.color)}
            name={project.icon}
          />
          <span>{project.name}</span>
        </Link>
      </SidebarMenuButton>
      {project.openCount > 0 ? (
        // Visible at rest; on desktop it yields to the action button on hover,
        // on mobile the action button is always shown so we hide the badge.
        <SidebarMenuBadge className="transition-opacity group-focus-within/menu-item:opacity-0 group-hover/menu-item:opacity-0 max-md:hidden">
          {project.openCount}
        </SidebarMenuBadge>
      ) : null}
      <ProjectActions project={project} />
    </SidebarMenuItem>
  )
}

function AppSidebar() {
  const projects = useQuery(api.projects.names)
  const params = useParams({ strict: false })
  const activeProjectId = params.projectId
  const { pathname } = useLocation()
  const organizationSlug = params.organizationSlug ?? ""
  const dashboardHref = workspaceHref(organizationSlug)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <div className="flex w-full items-center gap-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
              <OrganizationSwitcher
                afterCreateOrganizationUrl="/w/:slug/dashboard"
                afterSelectOrganizationUrl="/w/:slug/dashboard"
                hidePersonal
                appearance={{
                  elements: {
                    // Collapsed to icons, the switcher is just the org avatar:
                    // the name and chevron would overflow the narrow rail.
                    rootBox:
                      "min-w-0 flex-1 group-data-[collapsible=icon]:flex-none",
                    organizationSwitcherTrigger:
                      "w-full max-w-full !justify-start overflow-hidden group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center! group-data-[collapsible=icon]:p-0!",
                    organizationPreview:
                      "min-w-0 group-data-[collapsible=icon]:gap-0!",
                    organizationPreviewTextContainer:
                      "min-w-0 group-data-[collapsible=icon]:hidden!",
                    organizationPreviewMainIdentifier: "truncate",
                    organizationSwitcherTriggerIcon:
                      "group-data-[collapsible=icon]:hidden!",
                  },
                }}
              />
              <AppUserButton />
            </div>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname === dashboardHref}
                  tooltip="Dashboard"
                >
                  <Link
                    to="/w/$organizationSlug/dashboard"
                    params={{ organizationSlug }}
                  >
                    <LayoutDashboard />
                    <span>Dashboard</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={
                    pathname === workspaceHref(organizationSlug, "/sprints")
                  }
                  tooltip="Focus"
                >
                  <Link
                    to="/w/$organizationSlug/sprints"
                    params={{ organizationSlug }}
                  >
                    <IterationCcw />
                    <span>Focus</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={
                    pathname === workspaceHref(organizationSlug, "/tasks")
                  }
                  tooltip="Tasks"
                >
                  <Link
                    to="/w/$organizationSlug/tasks"
                    params={{ organizationSlug }}
                  >
                    <ListTodo />
                    <span>Tasks</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={
                    pathname === workspaceHref(organizationSlug, "/activity")
                  }
                  tooltip="Activity"
                >
                  <Link
                    to="/w/$organizationSlug/activity"
                    params={{ organizationSlug }}
                  >
                    <Activity />
                    <span>Activity</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={
                    pathname === workspaceHref(organizationSlug, "/archived")
                  }
                  tooltip="Archived"
                >
                  <Link
                    to="/w/$organizationSlug/archived"
                    params={{ organizationSlug }}
                  >
                    <Archive />
                    <span>Archived</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Projects</SidebarGroupLabel>
          <NewProjectDialog
            trigger={
              <DialogTrigger asChild>
                <SidebarGroupAction
                  aria-label="New project"
                  title="New project"
                >
                  <Plus />
                </SidebarGroupAction>
              </DialogTrigger>
            }
          />
          <SidebarGroupContent>
            <SidebarMenu>
              {projects === undefined ? (
                <>
                  <SidebarMenuItem>
                    <SidebarMenuSkeleton showIcon />
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuSkeleton showIcon />
                  </SidebarMenuItem>
                </>
              ) : projects.length === 0 ? (
                <li className="px-3 py-1.5 text-sm text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
                  No projects yet
                </li>
              ) : (
                projects.map((project) => (
                  <ProjectMenuItem
                    isActive={project._id === activeProjectId}
                    key={project._id}
                    organizationSlug={organizationSlug}
                    project={project}
                  />
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

function GlobalAddTask() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      const isTyping =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      if (isTyping) return
      if (event.key.toLowerCase() === "c" && !open) {
        event.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  return (
    <>
      <Suspense fallback={null}>
        {open ? <NewTaskDialog onOpenChange={setOpen} open /> : null}
      </Suspense>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-end p-4 md:p-6">
        <Button
          aria-label="Add task"
          className="pointer-events-auto shadow-lg md:hidden"
          onClick={() => setOpen(true)}
          size="lg"
        >
          <Plus /> Add task
        </Button>
      </div>
    </>
  )
}

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <div className="flex items-center gap-2 border-b px-3 py-2 md:hidden">
          <SidebarTrigger />
          <Logo />
        </div>
        {children}
      </SidebarInset>
      <GlobalAddTask />
    </SidebarProvider>
  )
}
