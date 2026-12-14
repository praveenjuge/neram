import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

const Toaster = lazy(() =>
  import("@/components/ui/sonner").then((mod) => ({ default: mod.Toaster })),
);

export function LazyToaster() {
  return (
    <ClientOnly>
      <Suspense fallback={null}>
        <Toaster position="bottom-right" />
      </Suspense>
    </ClientOnly>
  );
}
