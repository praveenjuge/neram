import { SITE_URL } from "@/lib/layout.shared";

const recoveryTargets = [
  { href: "/", label: "Home" },
  { href: "/docs", label: "Documentation", agentLabel: "Docs" },
  { href: "/sitemap.xml", label: "Sitemap" },
  { href: "/llms.txt", label: "llms.txt", agentLabel: "Site index" },
  { href: "/llms-full.txt", label: "llms-full.txt", agentLabel: "Full docs" },
  { href: "/robots.txt", label: "robots.txt", agentLabel: "Robots" },
] as const;

const agentRecoveryText = `# 404 Not Found (${new URL(SITE_URL).host})

This path does not exist.

Try:
${recoveryTargets
  .map(
    ({ href, label, ...target }) =>
      `- ${"agentLabel" in target ? target.agentLabel : label}: ${SITE_URL}${href}`,
  )
  .join("\n")}
`;

export function NotFound() {
  return (
    <main className="mx-auto flex min-h-svh max-w-2xl flex-col justify-center gap-6 p-6 text-sm">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Page Not Found</h1>
        <p className="mt-2 leading-6 text-muted-foreground">This page doesn&apos;t exist.</p>
      </div>

      <section>
        <h2 className="text-sm font-semibold">Where to Go</h2>
        <ul className="mt-2 list-inside list-disc space-y-1 text-muted-foreground">
          {recoveryTargets.map(({ href, label }) => (
            <li key={href}>
              <a href={href} className="underline underline-offset-4">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-sm font-semibold">For Agents</h2>
        <pre className="mt-2 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-5">
          {agentRecoveryText}
        </pre>
      </section>

      <p className="text-xs text-muted-foreground">
        Found a broken link?{" "}
        <a
          href="https://github.com/praveenjuge/neram/issues"
          className="underline underline-offset-4"
        >
          Report it on GitHub
        </a>
        .
      </p>
    </main>
  );
}
