import type { Id } from "@neram/convex/data-model";
import { useState } from "react";

export function useOpenTaskId(urlTaskId: Id<"tasks"> | null) {
  const [openTaskId, setOpenTaskId] = useState(urlTaskId);
  const [syncedTaskId, setSyncedTaskId] = useState(urlTaskId);
  if (urlTaskId !== syncedTaskId) {
    setSyncedTaskId(urlTaskId);
    setOpenTaskId(urlTaskId);
  }
  return [openTaskId, setOpenTaskId] as const;
}
