import { useAuthActions } from "@convex-dev/auth/react"
import { Link, useNavigate, useParams } from "@tanstack/react-router"
import { useQuery } from "convex-helpers/react/cache"
import {
  BookOpen,
  Check,
  ChevronsUpDown,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
} from "lucide-react"
import { useState } from "react"

import { api } from "@neram/convex/api"
import {
  CreateWorkspaceDialog,
  WorkspaceMark,
} from "@/components/create-workspace"
import { useTheme } from "@/components/theme-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenuButton } from "@/components/ui/sidebar"

/**
 * The sidebar's one menu: switch or create workspaces, open settings, then
 * docs, theme and sign out for the signed-in person.
 */
export function WorkspaceMenu() {
  const workspaces = useQuery(api.workspaces.listMine)
  const me = useQuery(api.users.me)
  const slug = useParams({ strict: false }).organizationSlug ?? ""
  const current = workspaces?.find((workspace) => workspace.slug === slug)
  const [creating, setCreating] = useState(false)
  const { theme, setTheme } = useTheme()
  const { signOut } = useAuthActions()
  const navigate = useNavigate()
  const name = current?.name ?? "Workspace"

  async function onSignOut() {
    await signOut()
    await navigate({ to: "/", reloadDocument: true })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            aria-label={`Workspace: ${name}`}
            className="pl-1.5"
            tooltip={name}
          >
            <WorkspaceMark name={name} />
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            <ChevronsUpDown className="text-muted-foreground" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            Workspaces
          </DropdownMenuLabel>
          {(workspaces ?? []).map((workspace) => (
            <DropdownMenuItem asChild key={workspace.organizationId}>
              <Link
                params={{ organizationSlug: workspace.slug }}
                to="/w/$organizationSlug/sprints"
              >
                <WorkspaceMark name={workspace.name} />
                <span className="min-w-0 flex-1 truncate">
                  {workspace.name}
                </span>
                {workspace.slug === slug ? <Check /> : null}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => setCreating(true)}>
            <Plus /> Create workspace
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link
              params={{ organizationSlug: slug }}
              to="/w/$organizationSlug/settings"
            >
              <Settings /> Members and settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href="/docs">
              <BookOpen /> Docs
            </a>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Monitor /> Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                onValueChange={(value) =>
                  setTheme(value as "light" | "dark" | "system")
                }
                value={theme}
              >
                <DropdownMenuRadioItem value="light">
                  <Sun /> Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">
                  <Moon /> Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  <Monitor /> System
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          {me?.email ? (
            <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
              {me.email}
            </DropdownMenuLabel>
          ) : null}
          <DropdownMenuItem onSelect={() => void onSignOut()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog onOpenChange={setCreating} open={creating} />
    </>
  )
}
