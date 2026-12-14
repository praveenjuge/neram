import { useCallback, useState } from "react";
import type { ReactNode } from "react";

import type { Id } from "@neram/convex/data-model";

export type DialogControlProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
};

export type ProjectRefProps = DialogControlProps & {
  id: Id<"projects">;
  name: string;
};

export function useControlledOpen(
  controlledOpen: boolean | undefined,
  onControlledOpenChange: ((open: boolean) => void) | undefined,
) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) {
        setInternalOpen(next);
      }
      onControlledOpenChange?.(next);
    },
    [controlledOpen, onControlledOpenChange],
  );
  return [open, setOpen] as const;
}
