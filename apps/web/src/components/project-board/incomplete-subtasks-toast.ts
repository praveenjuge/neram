import { toast } from "sonner";

import { dataFromError, messageFromError } from "@/lib/errors";

export function incompleteSubtasksToast(
  error: unknown,
  retry: () => Promise<null>,
  fallbackMessage = "Could not move the task.",
) {
  const raw = dataFromError(error)?.unfinishedCount ?? 0;
  const count = Number.isFinite(raw) ? raw : 0;
  toast.warning(`${count} subtask${count === 1 ? "" : "s"} still open`, {
    action: {
      label: "Move Anyway",
      onClick: () => {
        void retry().catch((retryError: unknown) =>
          toast.error(messageFromError(retryError, fallbackMessage)),
        );
      },
    },
    description: "Finish its subtasks first, or move it anyway.",
  });
}
