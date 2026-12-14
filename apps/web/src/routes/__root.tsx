import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { LazyToaster } from "@/components/lazy-toaster";
import { OfflineBanner } from "@/components/offline-banner";
import { ThemeProvider } from "@/components/theme-provider";
import { SITE_URL } from "@/lib/layout.shared";
import { BOOT_SCRIPT } from "@/lib/boot-script";
import appCss from "@/styles/globals.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Neram" },
      {
        name: "description",
        content:
          "Projects hold all work. One optional Sprint shows people and agents what to work on now.",
      },
      { name: "theme-color", content: "#8ff044" },
      { property: "og:site_name", content: "Neram" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: `${SITE_URL}/og.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      ...(import.meta.env.VITE_CONVEX_URL
        ? [
            {
              rel: "preconnect",
              href: new URL(import.meta.env.VITE_CONVEX_URL).origin,
            },
          ]
        : []),
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/pwa-icon.svg", type: "image/svg+xml" },
      {
        rel: "icon",
        href: "/pwa-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        rel: "icon",
        href: "/pwa-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      { rel: "apple-touch-icon", href: "/pwa-192.png", sizes: "192x192" },
    ],
    scripts: [{ children: BOOT_SCRIPT }],
  }),
  shellComponent: RootDocument,
  component: Outlet,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col text-sm antialiased">
        <OfflineBanner />
        <ThemeProvider>
          {children}
          <LazyToaster />
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
