import { useConvex } from "convex/react";
import type { FunctionReference } from "convex/server";
import { getFunctionName } from "convex/server";
import type { Value } from "convex/values";
import { useCallback } from "react";

import { api } from "@neram/convex/api";
import type { Id } from "@neram/convex/data-model";

// How long a warmed subscription is held open after a hover/focus. Long enough
// to bridge the navigation, short enough to release if the user never clicks.
const PREFETCH_TTL = 15_000;
const lastPrefetched = new Map<string, number>();

/**
 * Returns a callback that warms Convex queries on hover or focus. Each call
 * opens short-lived subscriptions, so when the user clicks, the page or
 * dialog renders from the warm cache instead of a skeleton. Route code
 * preloading is already handled by the router's `defaultPreload: "intent"`.
 */
export function usePrefetch() {
  const convex = useConvex();
  return useCallback(
    (queries: Array<[FunctionReference<"query">, Record<string, Value> | undefined]>) => {
      const now = Date.now();
      const unsubscribers: Array<() => void> = [];
      for (const [query, args = {}] of queries) {
        const key = `${getFunctionName(query)}:${JSON.stringify(args)}`;
        const previous = lastPrefetched.get(key);
        if (previous && now - previous < PREFETCH_TTL) {
          continue;
        }
        lastPrefetched.set(key, now);
        unsubscribers.push(convex.watchQuery(query, args).onUpdate(() => {}));
      }
      if (unsubscribers.length === 0) {
        return;
      }
      setTimeout(() => {
        for (const unsubscribe of unsubscribers) {
          unsubscribe();
        }
      }, PREFETCH_TTL);
    },
    [convex],
  );
}

/** Warms a project's board: the project and its tasks. */
export function useProjectPrefetch() {
  const prefetch = usePrefetch();
  return useCallback(
    (projectId: Id<"projects">) =>
      prefetch([
        [api.projects.get, { projectId }],
        [api.tasks.list, { projectId }],
      ]),
    [prefetch],
  );
}

/** Warms the task dialog: the task and its subtasks. */
export function useTaskPrefetch() {
  const prefetch = usePrefetch();
  return useCallback(
    (taskId: Id<"tasks">) => {
      // Tasks added a moment ago have a temporary id until the server answers.
      if (taskId.includes("-")) {
        return;
      }
      prefetch([
        [api.tasks.get, { taskId }],
        [api.subtasks.list, { taskId }],
      ]);
    },
    [prefetch],
  );
}
