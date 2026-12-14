import type { Id, TableNames } from "@neram/convex/data-model";

import { idFromString } from "./ids";

export type TaskSearch = {
  task?: Id<"tasks">;
  comment?: Id<"taskComments">;
};

// TanStack Router parses search values as JSON, so coerce ids back to strings.
function idParam<T extends TableNames>(value: unknown) {
  return value === undefined || value === null || value === ""
    ? undefined
    : idFromString<T>(String(value));
}

/** Raw search params, as TanStack Router hands them to `validateSearch`. */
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
  /** Omitted means "all", the default view. */
  view?: Exclude<AssigneeView, "all">;
  /** Due filters, comma-separated, e.g. `overdue,dueSoon`. */
  due?: string;
  /** `due` lists tasks by due date instead of the status board. */
  group?: "due";
};

const dueFilters: ReadonlyArray<DueFilter> = ["overdue", "dueSoon", "noDueDate"];

export function parseDueFilters(due: string | undefined): Set<DueFilter> {
  const wanted = new Set((due ?? "").split(","));
  return new Set(dueFilters.filter((filter) => wanted.has(filter)));
}

/** Writes due filters back in a stable order; undefined when there are none. */
export function formatDueFilters(filters: Set<DueFilter>): string | undefined {
  const value = dueFilters.filter((filter) => filters.has(filter)).join(",");
  return value || undefined;
}

/** The Tasks board keeps its filters in the URL so reloads and links keep them. */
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
    /** Set when the task dialog pushed its own history entry. */
    taskModal?: boolean;
  }
}
