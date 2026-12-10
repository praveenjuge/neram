import { Link } from "@tanstack/react-router"
import { Moon, Sun } from "vadivam-react"

import { Logo } from "@/components/logo"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"

/** GitHub's mark. Vadivam has no brand icons, so it lives here. */
function GitHubMark() {
  return (
    <svg aria-hidden className="size-4" fill="currentColor" viewBox="0 0 16 16">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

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
        <div className="ml-auto flex items-center gap-1">
          <Button
            asChild
            className="rounded-full text-muted-foreground"
            size="icon"
            variant="ghost"
          >
            <a
              aria-label="Neram on GitHub"
              href="https://github.com/praveenjuge/neram"
              rel="noreferrer"
              target="_blank"
            >
              <GitHubMark />
            </a>
          </Button>
          {themeToggle ? <ThemeButton /> : null}
          <Button asChild className="rounded-full px-4" variant="outline">
            <a href="/sign-in">Sign in</a>
          </Button>
        </div>
      </div>
    </header>
  )
}
