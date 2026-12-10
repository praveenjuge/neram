import {
  Activity,
  Bot,
  FolderKanban,
  Kanban,
  KeyRound,
  Keyboard,
  ListChecks,
  MessagesSquare,
  Plug,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sunrise,
  Target,
  Terminal,
  Users,
} from "vadivam-react"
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

// Each feature gets its own hue. Full class strings so Tailwind keeps them.
const features = [
  {
    icon: FolderKanban,
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    title: "Projects hold all work",
    desc: "Every task lives in a project with its own color and icon. Archive a project when it's done.",
  },
  {
    icon: Target,
    tone: "bg-lime-500/15 text-lime-700 dark:text-lime-400",
    title: "One optional Sprint",
    desc: "Run a 1, 2, or 4 week Sprint, or leave it open-ended. Unfinished work returns to Backlog.",
  },
  {
    icon: Kanban,
    tone: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    title: "Kanban without theater",
    desc: "To do, In progress, Done. Add an assignee, a due date, or a Sprint only when you need one.",
  },
  {
    icon: ListChecks,
    tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    title: "Subtasks that stay small",
    desc: "Break a task into checklist steps, reorder them, and tick them off as you go.",
  },
  {
    icon: MessagesSquare,
    tone: "bg-pink-500/10 text-pink-600 dark:text-pink-400",
    title: "Comments and replies",
    desc: "Talk about the work on the task itself, with threaded replies from people and agents.",
  },
  {
    icon: Activity,
    tone: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    title: "A quiet activity timeline",
    desc: "See who moved, finished, or added what, across every project in the workspace.",
  },
  {
    icon: Sunrise,
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    title: "Daily brief",
    desc: "Totals, Sprint goals, overdue work, and recent activity in one compact call.",
  },
  {
    icon: Plug,
    tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    title: "MCP, local or hosted",
    desc: "Run neram mcp over stdio, or call the hosted Streamable HTTP endpoint with the same tools.",
  },
  {
    icon: Bot,
    tone: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    title: "Agents do real work",
    desc: "Over 40 tools to capture, move, complete, comment, and plan, with your identity.",
  },
  {
    icon: Sparkles,
    tone: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
    title: "Prompts built in",
    desc: "plan-sprint, daily-standup, project-retro, and triage-capture are ready for any client.",
  },
  {
    icon: Terminal,
    tone: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
    title: "Scriptable by design",
    desc: "Every command has --json. Pipe to jq, run in CI, or let your agent call it directly.",
  },
  {
    icon: KeyRound,
    tone: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400",
    title: "Sign in with a code",
    desc: "neram login shows a one-time code to approve in the browser. Tokens go to the OS keychain.",
  },
  {
    icon: ShieldCheck,
    tone: "bg-green-500/10 text-green-600 dark:text-green-400",
    title: "Safe by default",
    desc: "Deleting a project or ending a Sprint needs an explicit confirmation, even from an agent.",
  },
  {
    icon: Users,
    tone: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    title: "Workspaces and roles",
    desc: "Invite by email, set admin or member roles, and switch workspaces in one click.",
  },
  {
    icon: Keyboard,
    tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    title: "Keyboard first",
    desc: "A command menu and board shortcuts keep your hands on the keys.",
  },
  {
    icon: Smartphone,
    tone: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
    title: "Web, iPhone, and Android",
    desc: "Native apps for iPhone, iPad, Mac, and Android share the same projects and Sprint.",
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
        <section className="mx-auto max-w-6xl px-5 pt-8 pb-16">
          <div className="border-t pt-10">
            <h2 className="text-xs font-medium tracking-widest text-muted-foreground uppercase">
              Everything in Neram
            </h2>
            <div className="mt-8 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((f) => (
                <div key={f.title} className="space-y-3">
                  <div
                    className={`flex size-8 items-center justify-center rounded-lg ${f.tone}`}
                  >
                    <f.icon aria-hidden size={16} strokeWidth={2} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-medium">{f.title}</h3>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {f.desc}
                    </p>
                  </div>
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
