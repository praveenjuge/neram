import { OrganizationList } from "@clerk/tanstack-react-start"
import { auth } from "@clerk/tanstack-react-start/server"
import { createFileRoute, redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"

import { AppProviders } from "@/components/app-providers"
import { HOSTED_SIGN_IN_URL } from "@/lib/layout.shared"
import { workspaceHref } from "@/lib/workspace"

const getWorkspaceAuth = createServerFn({ method: "GET" }).handler(
  async () => {
    const { orgSlug, userId } = await auth()
    return { orgSlug: orgSlug ?? null, signedIn: Boolean(userId) }
  }
)

export const Route = createFileRoute("/w/")({
  // Auth is checked on the server; the organization list renders in the
  // browser, where Clerk's components run.
  ssr: "data-only",
  beforeLoad: async () => {
    const { orgSlug, signedIn } = await getWorkspaceAuth()
    if (!signedIn) throw redirect({ href: HOSTED_SIGN_IN_URL })
    if (orgSlug) throw redirect({ href: workspaceHref(orgSlug) })
  },
  head: () => ({ meta: [{ title: "Workspaces — Neram" }] }),
  component: WorkspacePage,
})

function WorkspacePage() {
  return (
    <AppProviders>
      <main className="grid min-h-svh place-items-center bg-muted/30 p-6">
        <OrganizationList
          afterCreateOrganizationUrl="/w/:slug/dashboard"
          afterSelectOrganizationUrl="/w/:slug/dashboard"
          hidePersonal
        />
      </main>
    </AppProviders>
  )
}
