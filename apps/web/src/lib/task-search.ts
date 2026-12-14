import type { Id, TableNames } from "@neram/convex/data-model";

import { isId } from "./ids";

export type TaskSearch = {
  task?: Id<"tasks">;
  comment?: Id<"taskComments">;
};

// TanStack Router parses search values as JSON, so coerce ids back to strings.
function idParam<T extends TableNames>(value: unknown): Id<T> | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const text = String(value);
  return isId<T>(text) ? text : undefined;
}

type RawTaskSearch = { task?: unknown; comment?: unknown };

export function validateTaskSearch(search: RawTaskSearch): TaskSearch {
  return {
    task: idParam<"tasks">(search.task),
    comment: idParam<"taskComments">(search.comment),
  };
}

export type AssigneeView = "mine" | "unassigned" | "all";
export type DueFilter = "overdue" | "dueSoon" | "noDueDate";

export type TasksBoardSearch = TaskSearch & {
  view?: Exclude<AssigneeView, "all">;
  due?: string;
  group?: "due";
};

const dueFilters: ReadonlyArray<DueFilter> = ["overdue", "dueSoon", "noDueDate"];

export function parseDueFilters(due: string | undefined): Set<DueFilter> {
  const wanted = new Set((due ?? "").split(","));
  return new Set(dueFilters.filter((filter) => wanted.has(filter)));
}

export function formatDueFilters(filters: Set<DueFilter>): string | undefined {
  const value = dueFilters.filter((filter) => filters.has(filter)).join(",");
  return value || undefined;
}

export function validateTasksBoardSearch(
  search: RawTaskSearch & { view?: unknown; due?: unknown; group?: unknown },
): TasksBoardSearch {
  const view = search.view === "mine" || search.view === "unassigned" ? search.view : undefined;
  const due =
    typeof search.due === "string" ? formatDueFilters(parseDueFilters(search.due)) : undefined;
  const group = search.group === "due" ? "due" : undefined;
  return { ...validateTaskSearch(search), view, due, group };
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    taskModal?: boolean;
  }
}
