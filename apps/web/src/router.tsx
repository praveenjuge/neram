import { createRouter } from "@tanstack/react-router";

import { NotFound } from "@/components/not-found";
import { OfflineAwareLoading } from "@/components/offline-aware-loading";
import { routeTree } from "@/routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    defaultPreload: "intent",
    defaultPendingComponent: OfflineAwareLoading,
    defaultNotFoundComponent: NotFound,
    scrollRestoration: true,
    defaultViewTransition: {
      types: ({ fromLocation, pathChanged }) => (fromLocation && pathChanged ? ["page"] : false),
    },
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
