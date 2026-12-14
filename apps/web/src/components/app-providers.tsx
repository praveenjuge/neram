import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient, useConvexAuth } from "convex/react";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache";
import { useEffect } from "react";
import type { ReactNode } from "react";

import { api } from "@neram/convex/api";
import { MissingEnv } from "@/components/missing-env";
import { clearSavedQueries } from "@/lib/query";

const convexUrl = import.meta.env.VITE_CONVEX_URL;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

const authApi = {
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  isAuthenticated: api.auth.isAuthenticated,
};

export function AppProviders({ children }: { children: ReactNode }) {
  if (!convex) {
    return <MissingEnv />;
  }
  return (
    <ConvexAuthProvider api={authApi} client={convex}>
      <ConvexQueryCacheProvider>
        <ForgetSavedDataWhenSignedOut />
        {children}
      </ConvexQueryCacheProvider>
    </ConvexAuthProvider>
  );
}

/** Saved query results belong to one person; drop them once signed out. */
function ForgetSavedDataWhenSignedOut() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      clearSavedQueries();
    }
  }, [isLoading, isAuthenticated]);
  return null;
}
