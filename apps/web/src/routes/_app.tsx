import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";

import { AppProviders } from "@/components/app-providers";
import { TooltipProvider } from "@/components/ui/tooltip";

// Sign-in and the workspace run on Convex in the browser. The session lives
// in localStorage, so these pages skip SSR.
export const Route = createFileRoute("/_app")({
  ssr: false,
  component: AppRoot,
});

/** Register the service worker once the app has settled. */
function useServiceWorker() {
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
      return;
    }
    const register = () => void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    if (document.readyState === "complete") {
      const id = setTimeout(register, 2000);
      return () => clearTimeout(id);
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);
}

function AppRoot() {
  useServiceWorker();
  return (
    <AppProviders>
      <TooltipProvider>
        <Outlet />
      </TooltipProvider>
    </AppProviders>
  );
}
