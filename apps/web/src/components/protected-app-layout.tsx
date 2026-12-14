import type { ReactNode } from "react";

import { Protected } from "@/components/app-shell";
import { WorkspaceGate } from "@/components/workspace-gate";

export function ProtectedAppLayout({ children }: { children: ReactNode }) {
  return (
    <Protected>
      <WorkspaceGate>{children}</WorkspaceGate>
    </Protected>
  );
}
