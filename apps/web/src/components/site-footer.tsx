import { Link } from "@tanstack/react-router"

import { LogoMark } from "@/components/logo"

const linkClass = "transition hover:text-foreground"

export function SiteFooter() {
  return (
    <footer className="border-t border-border/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <LogoMark className="size-5" />
          <span className="font-medium text-foreground">Neram</span>
          <span>· Open source, MIT licensed</span>
        </div>
        <nav aria-label="Footer" className="flex items-center gap-5">
          <Link className={linkClass} params={{ _splat: "" }} to="/docs/$">
            Docs
          </Link>
          <a
            className={linkClass}
            href="https://github.com/praveenjuge/neram"
            rel="noreferrer"
            target="_blank"
          >
            GitHub
          </a>
          <Link
            className={linkClass}
            params={{ _splat: "privacy" }}
            preload={false}
            to="/docs/$"
          >
            Privacy
          </Link>
          <Link
            className={linkClass}
            params={{ _splat: "terms" }}
            preload={false}
            to="/docs/$"
          >
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  )
}
