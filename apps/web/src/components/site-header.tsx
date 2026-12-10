import { Link } from "@tanstack/react-router"
import { Moon, Sun } from "lucide-react"

import { Logo } from "@/components/logo"
import { useTheme } from "@/components/theme-provider"
import { HOSTED_SIGN_IN_URL } from "@/lib/layout.shared"

function ThemeButton() {
  const { setTheme } = useTheme()
  return (
    <button
      aria-label="Toggle theme"
      className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
      onClick={() =>
        setTheme(
          document.documentElement.classList.contains("dark") ? "light" : "dark"
        )
      }
      type="button"
    >
      <Sun className="size-4 dark:hidden" />
      <Moon className="hidden size-4 dark:block" />
    </button>
  )
}

/** Header for the public site: the home page and the docs. */
export function SiteHeader({ themeToggle = false }: { themeToggle?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="flex h-14 items-center gap-6 px-4">
        <Link aria-label="Neram home" to="/">
          <Logo />
        </Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
          <Link
            activeProps={{ className: "text-foreground" }}
            className="transition hover:text-foreground"
            params={{ _splat: "" }}
            to="/docs/$"
          >
            Docs
          </Link>
          <a
            className="transition hover:text-foreground"
            href="https://github.com/praveenjuge/neram"
            rel="noreferrer"
            target="_blank"
          >
            GitHub
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {themeToggle ? <ThemeButton /> : null}
          <a
            className="inline-flex h-8 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition hover:opacity-90"
            href={HOSTED_SIGN_IN_URL}
          >
            Sign in
          </a>
        </div>
      </div>
    </header>
  )
}
