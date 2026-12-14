import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";

import { AppProviders } from "@/components/app-providers";
import { AppShellSkeleton } from "@/components/app-shell-skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { savedQueriesReady } from "@/lib/saved-queries";

export const Route = createFileRoute("/_app")({
  ssr: false,
  pendingComponent: AppShellSkeleton,
  pendingMinMs: 0,
  beforeLoad: () => savedQueriesReady(),
  component: AppRoot,
});

const RELOADED_KEY = "neram.reloadedForUpdate";

function useServiceWorker() {
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
      return;
    }
    const register = () => void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(register, { timeout: 1000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(register, 500);
    return () => clearTimeout(id);
  }, []);
}

function useReloadOnStaleChunks() {
  useEffect(() => {
    const onPreloadError = (event: Event) => {
      if (sessionStorage.getItem(RELOADED_KEY)) {
        return;
      }
      event.preventDefault();
      sessionStorage.setItem(RELOADED_KEY, "1");
      location.reload();
    };
    const forget = setTimeout(() => sessionStorage.removeItem(RELOADED_KEY), 10_000);
    window.addEventListener("vite:preloadError", onPreloadError);
    return () => {
      clearTimeout(forget);
      window.removeEventListener("vite:preloadError", onPreloadError);
    };
  }, []);
}

function AppRoot() {
  useServiceWorker();
  useReloadOnStaleChunks();
  return (
    <AppProviders>
      <TooltipProvider>
        <Outlet />
      </TooltipProvider>
    </AppProviders>
  );
}
