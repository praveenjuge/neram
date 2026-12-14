import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { QueriesEnabledContext, useQuery } from "@/lib/query";
import { useConvexAuth } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Activity,
  Archive,
  ListTodo,
  IterationCcw,
  Ellipsis as MoreHorizontal,
  Plus,
} from "vadivam-react";
import { lazy, Suspense, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { api } from "@neram/convex/api";
import { Button } from "@/components/ui/button";
import { NewProjectDialog } from "@/components/project-dialogs/new-project-dialog";
import { DialogTrigger } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { WorkspaceMenu } from "@/components/workspace-menu";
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
} from "@/components/ui/sidebar";
import { Logo } from "@/components/logo";
import { WarmUp } from "@/components/warm-up";
import { ProjectActions } from "@/components/project-actions";
import { usePrefetch, useProjectPrefetch } from "@/lib/prefetch";
import { getProjectColorText } from "@/lib/project-colors";
import { ProjectIcon } from "@/lib/project-icons";
import { hasSavedSession } from "@/lib/auth";
import { htmlElementOf } from "@/lib/dom";
import { isPlaceholderId } from "@/lib/ids";
import { cn } from "@/lib/utils";
import { workspaceHref } from "@/lib/workspace";

const NewTaskDialog = lazy(() =>
  import("@/components/project-board/new-task-dialog").then((mod) => ({
    default: mod.NewTaskDialog,
  })),
);

type SidebarProject = FunctionReturnType<typeof api.projects.names>[number];

function LoadingScreen() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <Spinner className="size-6 text-muted-foreground" />
    </main>
  );
}

function RedirectToSignIn() {
  const navigate = useNavigate();
  const [redirect] = useState(() => location.pathname + location.search);
  useEffect(() => {
    void navigate({ to: "/sign-in", search: { redirect }, replace: true });
  }, [navigate, redirect]);
  return <LoadingScreen />;
}

function hasAuthCallback() {
  return new URLSearchParams(location.search).has("code");
}

export function Protected({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [savedSession] = useState(hasSavedSession);
  if (isAuthenticated || (isLoading && savedSession)) {
    return (
      <QueriesEnabledContext.Provider value={isAuthenticated}>
        {children}
      </QueriesEnabledContext.Provider>
    );
  }
  if (isLoading && hasAuthCallback()) {
    return <LoadingScreen />;
  }
  return <RedirectToSignIn />;
}

function ProjectMenuItem({
  project,
  isActive,
  organizationSlug,
}: {
  project: SidebarProject;
  isActive: boolean;
  organizationSlug: string;
}) {
  const prefetch = useProjectPrefetch();
  return (
    <SidebarMenuItem
      className={cn(isPlaceholderId(project._id) && "animate-in duration-200 fade-in-0")}
    >
      <SidebarMenuButton asChild isActive={isActive} tooltip={project.name}>
        <Link
          to="/w/$organizationSlug/projects/$projectId"
          params={{ organizationSlug, projectId: project._id }}
          onFocus={() => prefetch(project._id)}
          onPointerEnter={() => prefetch(project._id)}
        >
          <ProjectIcon className={getProjectColorText(project.color)} name={project.icon} />
          <span>{project.name}</span>
        </Link>
      </SidebarMenuButton>
      {project.openCount > 0 ? (
        <SidebarMenuBadge className="transition-opacity group-focus-within/menu-item:opacity-0 group-hover/menu-item:opacity-0 max-md:hidden">
          {project.openCount}
        </SidebarMenuBadge>
      ) : null}
      <ProjectActions
        project={project}
        side="right"
        trigger={
          <SidebarMenuAction aria-label={`${project.name} actions`} showOnHover>
            <MoreHorizontal />
          </SidebarMenuAction>
        }
      />
    </SidebarMenuItem>
  );
}

function AppSidebar() {
  const prefetch = usePrefetch();
  const projects = useQuery(api.projects.names);
  const params = useParams({ strict: false });
  const activeProjectId = params.projectId;
  const { pathname } = useLocation();
  const organizationSlug = params.organizationSlug ?? "";
  const archivedHref = workspaceHref(organizationSlug, "/archived");

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <WorkspaceMenu />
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
                  isActive={pathname === workspaceHref(organizationSlug, "/tasks")}
                  tooltip="Tasks"
                >
                  <Link
                    onFocus={() => prefetch([[api.tasks.listAll, { assignedToMe: false }]])}
                    onPointerEnter={() => prefetch([[api.tasks.listAll, { assignedToMe: false }]])}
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
                  isActive={pathname === workspaceHref(organizationSlug, "/sprints")}
                  tooltip="Sprint"
                >
                  <Link
                    onFocus={() => prefetch([[api.sprints.current, {}]])}
                    onPointerEnter={() => prefetch([[api.sprints.current, {}]])}
                    to="/w/$organizationSlug/sprints"
                    params={{ organizationSlug }}
                  >
                    <IterationCcw />
                    <span>Sprint</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname === workspaceHref(organizationSlug, "/activity")}
                  tooltip="Activity"
                >
                  <Link to="/w/$organizationSlug/activity" params={{ organizationSlug }}>
                    <Activity />
                    <span>Activity</span>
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
                <SidebarGroupAction aria-label="New project" title="New project">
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
              ) : (
                <>
                  {projects.map((project) => (
                    <ProjectMenuItem
                      isActive={project._id === activeProjectId}
                      key={project._id}
                      organizationSlug={organizationSlug}
                      project={project}
                    />
                  ))}
                  {projects.length === 0 ? (
                    <SidebarMenuItem>
                      <NewProjectDialog
                        trigger={
                          <DialogTrigger asChild>
                            <SidebarMenuButton
                              className="text-sidebar-foreground/70"
                              data-testid="new-project-trigger"
                              tooltip="New project"
                            >
                              <Plus />
                              <span>New Project</span>
                            </SidebarMenuButton>
                          </DialogTrigger>
                        }
                      />
                    </SidebarMenuItem>
                  ) : null}
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      asChild
                      className="text-sidebar-foreground/70"
                      isActive={pathname === archivedHref}
                      tooltip="Archived"
                    >
                      <Link to="/w/$organizationSlug/archived" params={{ organizationSlug }}>
                        <Archive />
                        <span>Archived</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}

const CommandPalette = lazy(() =>
  import("@/components/command-palette").then((mod) => ({
    default: mod.CommandPalette,
  })),
);
const ShortcutsDialog = lazy(() =>
  import("@/components/command-palette").then((mod) => ({
    default: mod.ShortcutsDialog,
  })),
);

function isTyping(target: EventTarget | null) {
  const element = htmlElementOf(target);
  const tag = element?.tagName;
  return (
    tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(element?.isContentEditable)
  );
}

function GlobalAddTask() {
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) {
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette((value) => !value);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isTyping(event.target)) {
        return;
      }
      if (event.key.toLowerCase() === "c" && !open) {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "?") {
        event.preventDefault();
        setShortcuts(true);
      }
    }
    const openNewTask = () => setOpen(true);
    const openShortcuts = () => setShortcuts(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("neram:new-task", openNewTask);
    window.addEventListener("neram:shortcuts", openShortcuts);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("neram:new-task", openNewTask);
      window.removeEventListener("neram:shortcuts", openShortcuts);
    };
  }, [open]);

  return (
    <>
      <Suspense fallback={null}>
        {open ? <NewTaskDialog onOpenChange={setOpen} open /> : null}
        {palette ? <CommandPalette onOpenChange={setPalette} open /> : null}
        {shortcuts ? <ShortcutsDialog onOpenChange={setShortcuts} open /> : null}
      </Suspense>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-end p-4 md:p-6">
        <Button
          aria-label="Add task"
          className="pointer-events-auto shadow-lg md:hidden"
          onClick={() => setOpen(true)}
          size="lg"
        >
          <Plus /> Add Task
        </Button>
      </div>
    </>
  );
}

function sidebarOpenByDefault() {
  return !document.cookie.split("; ").includes("sidebar_state=false");
}

export function AppLayout({ children }: { children: ReactNode }) {
  const [defaultOpen] = useState(sidebarOpenByDefault);
  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar />
      <SidebarInset className="[view-transition-name:page]">
        <div className="flex items-center gap-2 border-b px-3 py-2 md:hidden">
          <SidebarTrigger />
          <Logo />
        </div>
        {children}
      </SidebarInset>
      <GlobalAddTask />
      <WarmUp />
    </SidebarProvider>
  );
}
