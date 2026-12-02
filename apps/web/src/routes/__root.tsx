import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router"
import { RootProvider } from "fumadocs-ui/provider/tanstack"
import type { ReactNode } from "react"

import { LazyToaster } from "@/components/lazy-toaster"
import { OfflineBanner } from "@/components/offline-banner"
import { ThemeProvider } from "@/components/theme-provider"
import { TooltipProvider } from "@/components/ui/tooltip"
import { SITE_URL } from "@/lib/layout.shared"
import appCss from "@/styles/globals.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Neram — Quiet commitments for teams and agents" },
      {
        name: "description",
        content:
          "Organization-wide projects and Sprints. Give your coding agent a workspace with CLI and MCP.",
      },
      { name: "theme-color", content: "#8ff044" },
      { property: "og:site_name", content: "Neram" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: `${SITE_URL}/og/home.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/pwa-icon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/pwa-192.png", sizes: "192x192", type: "image/png" },
      { rel: "icon", href: "/pwa-512.png", sizes: "512x512", type: "image/png" },
      { rel: "apple-touch-icon", href: "/pwa-192.png", sizes: "192x192" },
    ],
  }),
  shellComponent: RootDocument,
  component: Outlet,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col text-sm antialiased">
        <OfflineBanner />
        <ThemeProvider>
          <TooltipProvider>
            <RootProvider theme={{ enabled: false }}>{children}</RootProvider>
            <LazyToaster />
          </TooltipProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}
