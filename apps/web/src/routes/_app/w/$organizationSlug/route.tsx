import { createFileRoute, Outlet } from "@tanstack/react-router";

import { ProtectedAppLayout } from "@/components/protected-app-layout";

// Signed-out visitors are sent to /sign-in by <Protected>.
export const Route = createFileRoute("/_app/w/$organizationSlug")({
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  return (
    <ProtectedAppLayout>
      <Outlet />
    </ProtectedAppLayout>
  );
}
