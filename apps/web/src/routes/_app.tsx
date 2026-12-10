import { createFileRoute, Outlet } from "@tanstack/react-router"

import { AppProviders } from "@/components/app-providers"
import { TooltipProvider } from "@/components/ui/tooltip"

// Sign-in and the workspace run on Convex in the browser. The session lives
// in localStorage, so these pages skip SSR.
export const Route = createFileRoute("/_app")({
  ssr: false,
  component: AppRoot,
})

function AppRoot() {
  return (
    <AppProviders>
      <TooltipProvider>
        <Outlet />
      </TooltipProvider>
    </AppProviders>
  )
}
