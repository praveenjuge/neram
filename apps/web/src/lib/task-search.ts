import type { Id, TableNames } from "@neram/convex/data-model"

export type TaskSearch = {
  task?: Id<"tasks">
  comment?: Id<"taskComments">
}

// TanStack Router parses search values as JSON, so coerce ids back to strings.
function idParam<T extends TableNames>(value: unknown) {
  return value === undefined || value === null || value === ""
    ? undefined
    : (String(value) as Id<T>)
}

export function validateTaskSearch(search: Record<string, unknown>): TaskSearch {
  return {
    task: idParam<"tasks">(search.task),
    comment: idParam<"taskComments">(search.comment),
  }
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set when the task dialog pushed its own history entry. */
    taskModal?: boolean
  }
}
