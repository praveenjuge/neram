import { Link } from "@tanstack/react-router"
import { Moon, Sun } from "vadivam-react"

import { Logo } from "@/components/logo"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"

function ThemeButton() {
  const { setTheme } = useTheme()
  return (
    <Button
      aria-label="Toggle theme"
      className="rounded-full text-muted-foreground"
      onClick={() =>
        setTheme(
          document.documentElement.classList.contains("dark") ? "light" : "dark"
        )
      }
      size="icon"
      type="button"
      variant="ghost"
    >
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </Button>
  )
}

/** Header for the public site: the home page and the docs. */
export function SiteHeader({ themeToggle = false }: { themeToggle?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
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
          <Button asChild className="rounded-full px-4" variant="outline">
            <a href="/sign-in">Sign in</a>
          </Button>
        </div>
      </div>
    </header>
  )
}
