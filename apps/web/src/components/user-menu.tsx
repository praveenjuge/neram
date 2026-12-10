import { useAuthActions } from "@convex-dev/auth/react"
import { useNavigate } from "@tanstack/react-router"
import { useQuery } from "convex-helpers/react/cache"
import { BookOpen, LogOut, Monitor, Moon, Sun } from "lucide-react"

import { api } from "@neram/convex/api"
import { useTheme } from "@/components/theme-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { UserAvatar } from "@/components/user-avatar"

/** The signed-in person's menu: docs, theme and sign out. */
export function UserMenu() {
  const me = useQuery(api.users.me)
  const { setTheme } = useTheme()
  const { signOut } = useAuthActions()
  const navigate = useNavigate()
  const email = me?.email ?? "Account"

  async function onSignOut() {
    await signOut()
    await navigate({ to: "/", reloadDocument: true })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex size-8 shrink-0 items-center justify-center rounded-full ring-sidebar-ring outline-hidden focus-visible:ring-3"
      >
        <UserAvatar className="size-8 text-xs" name={email} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="truncate">{email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href="/docs">
            <BookOpen /> Docs
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setTheme("light")}>
          <Sun /> Light theme
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("dark")}>
          <Moon /> Dark theme
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("system")}>
          <Monitor /> System theme
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void onSignOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
