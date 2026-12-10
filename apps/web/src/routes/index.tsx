import { IterationCcw, Kanban, Terminal, Users } from "vadivam-react"
import { createFileRoute, Link } from "@tanstack/react-router"

import { CopyCommand } from "@/components/copy-command"
import { Button } from "@/components/ui/button"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { SITE_URL } from "@/lib/layout.shared"

const title = "Neram — A quieter way to focus"
const description =
  "Projects hold all work. One optional Sprint keeps humans and agents focused on what matters now."

// `/` is a prerendered static file, so the Worker never sees the request.
// Convex Auth keeps a refresh token in localStorage while a session exists;
// send signed-in visitors on to their workspace before first paint.
const signedInRedirect = `try{if(Object.keys(localStorage).some(function(k){return k.indexOf("__convexAuthRefreshToken_")===0}))location.replace("/w")}catch(e){}`

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: SITE_URL },
    ],
    links: [{ rel: "canonical", href: SITE_URL }],
    scripts: [{ children: signedInRedirect }],
  }),
  component: HomePage,
})

const mcpOneLiner = "npx neram login && npx neram mcp"

const features = [
  {
    icon: IterationCcw,
    title: "One focus across projects",
    desc: "Projects hold all work. An optional Sprint shows what matters now, and unfinished work returns to Backlog.",
  },
  {
    icon: Terminal,
    title: "Scriptable by design",
    desc: "Every command has --json. Pipe to jq, run in CI, or let your agent call it directly.",
  },
  {
    icon: Kanban,
    title: "Kanban without theater",
    desc: "To do, In progress, Done. Add an assignee, a due date, or a place in the Sprint only when you need one.",
  },
  {
    icon: Users,
    title: "Workspaces",
    desc: "A workspace is the tenant. Invite by email, set admin or member roles, switch in one click.",
  },
]

const steps = [
  {
    n: "01",
    title: "Connect your workspace",
    body: "neram login shows a one-time code you approve in the browser, then pick a workspace. Tokens go to the OS keychain, or a 0600 file on Linux.",
  },
  {
    n: "02",
    title: "Plan the Sprint",
    body: "Start an optional 1, 2, or 4 week Sprint—or leave it open-ended—then choose a few Backlog tasks.",
  },
  {
    n: "03",
    title: "Let agents execute",
    body: "Agents call daily_brief, capture_task, move_task, complete_task via MCP — same identity you use in the browser.",
  },
]

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Neram",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Web, macOS, Linux, iOS",
  url: SITE_URL,
  description:
    "Projects hold all work. One optional Sprint keeps humans and agents focused on what matters now.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  license: "https://github.com/praveenjuge/neram/blob/main/LICENSE",
}

type PreviewTask = {
  title: string
  tag: string
  sprint?: boolean
  agent?: boolean
}

const previewColumns: Array<{ title: string; tasks: PreviewTask[] }> = [
  {
    title: "To do",
    tasks: [
      { title: "Write the onboarding email", tag: "Launch", sprint: true },
      { title: "Audit slow queries", tag: "Backend" },
    ],
  },
  {
    title: "In progress",
    tasks: [
      {
        title: "Agent drafts release notes",
        tag: "Launch",
        sprint: true,
        agent: true,
      },
    ],
  },
  {
    title: "Done",
    tasks: [
      { title: "Ship sign-in with email links", tag: "Auth", sprint: true },
      { title: "Add the MCP server", tag: "Agents", agent: true },
    ],
  },
]

/** A small, static picture of a board: what the app looks like inside. */
function BoardPreview() {
  return (
    <div
      aria-label="A board with To do, In progress and Done columns"
      className="mx-auto mt-10 grid max-w-4xl gap-3 rounded-2xl border bg-muted/30 p-3 shadow-sm sm:grid-cols-3"
      role="img"
    >
      {previewColumns.map((column) => (
        <div className="grid content-start gap-2" key={column.title}>
          <div className="flex items-center justify-between px-1 text-xs font-medium text-muted-foreground">
            {column.title}
            <span>{column.tasks.length}</span>
          </div>
          {column.tasks.map((task) => (
            <div
              className="grid gap-2 rounded-xl border bg-background p-3 text-left text-sm"
              key={task.title}
            >
              <span className="leading-snug">{task.title}</span>
              <span className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {task.tag}
                </span>
                {task.sprint ? (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-foreground">
                    Sprint
                  </span>
                ) : null}
                {task.agent ? (
                  <span className="rounded-full bg-muted px-2 py-0.5">
                    by an agent
                  </span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-5 pt-12 pb-10 md:pt-16">
          <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
            <h1 className="font-display text-4xl leading-none font-medium tracking-tight text-balance md:text-5xl">
              Work that stays
              <br />
              <span className="font-light text-muted-foreground">
                where agents can find it.
              </span>
            </h1>

            <p className="mt-4 max-w-[48ch] text-base leading-7 text-muted-foreground">
              Neram keeps projects calm and durable, with one optional Sprint
              for what matters now and the same context for people and agents.
            </p>

            <div className="mt-6 w-full max-w-md">
              <CopyCommand command={mcpOneLiner} />
            </div>
            <div className="mt-4 flex items-center gap-3 text-sm">
              <Button asChild>
                <Link to="/w">Open the web app</Link>
              </Button>
              <Link
                className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                params={{ _splat: "" }}
                to="/docs/$"
              >
                Read the docs
              </Link>
            </div>
          </div>
          <BoardPreview />
        </section>

        {/* Features */}
        <section className="mx-auto max-w-6xl px-5 py-8">
          <div className="grid gap-x-8 gap-y-6 border-t pt-8 md:grid-cols-2">
            {features.map((f) => (
              <div key={f.title} className="flex gap-3">
                <f.icon
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  size={16}
                />
                <div className="space-y-1">
                  <h3 className="text-sm leading-none font-medium">
                    {f.title}
                  </h3>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {f.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-6xl px-5 pt-8 pb-12">
          <div className="border-t pt-8">
            <h2 className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
              How it works
            </h2>
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {steps.map((s) => (
                <div key={s.n} className="space-y-2">
                  <div className="font-mono text-xs text-muted-foreground">
                    {s.n}
                  </div>
                  <div className="text-sm font-medium">{s.title}</div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {s.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />

      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        type="application/ld+json"
      />
    </>
  )
}
