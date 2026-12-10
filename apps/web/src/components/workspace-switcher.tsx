import { Link, useParams } from "@tanstack/react-router"
import { useQuery } from "convex-helpers/react/cache"
import { Check, ChevronsUpDown, Plus, Settings } from "lucide-react"
import { useState } from "react"

import { api } from "@neram/convex/api"
import {
  CreateWorkspaceDialog,
  WorkspaceMark,
} from "@/components/create-workspace"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenuButton } from "@/components/ui/sidebar"

/** The sidebar's workspace menu: switch, open settings, or create one. */
export function WorkspaceSwitcher() {
  const workspaces = useQuery(api.workspaces.listMine)
  const slug = useParams({ strict: false }).organizationSlug ?? ""
  const current = workspaces?.find((workspace) => workspace.slug === slug)
  const [creating, setCreating] = useState(false)
  const name = current?.name ?? "Workspace"

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            aria-label={`Workspace: ${name}`}
            className="min-w-0 flex-1 pl-1.5"
            tooltip={name}
          >
            <WorkspaceMark name={name} />
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            <ChevronsUpDown className="text-muted-foreground" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {(workspaces ?? []).map((workspace) => (
            <DropdownMenuItem asChild key={workspace.organizationId}>
              <Link
                params={{ organizationSlug: workspace.slug }}
                to="/w/$organizationSlug/dashboard"
              >
                <WorkspaceMark name={workspace.name} />
                <span className="min-w-0 flex-1 truncate">
                  {workspace.name}
                </span>
                {workspace.slug === slug ? <Check /> : null}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link
              params={{ organizationSlug: slug }}
              to="/w/$organizationSlug/settings"
            >
              <Settings /> Members and settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setCreating(true)}>
            <Plus /> Create workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog onOpenChange={setCreating} open={creating} />
    </>
  )
}
