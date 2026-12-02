import { createFileRoute, Outlet } from "@tanstack/react-router"

import { AppProviders } from "@/components/app-providers"
import { ProtectedAppLayout } from "@/components/protected-app-layout"

// The workspace runs on live Convex queries in the browser, so it skips SSR.
// Signed-out visitors are sent to Clerk's sign-in by <Protected>.
export const Route = createFileRoute("/w/$organizationSlug")({
  ssr: false,
  component: WorkspaceLayout,
})

function WorkspaceLayout() {
  return (
    <AppProviders>
      <ProtectedAppLayout>
        <Outlet />
      </ProtectedAppLayout>
    </AppProviders>
  )
}
