import { useParams } from "@tanstack/react-router";
import { useConvex } from "convex/react";
import type { FunctionReference } from "convex/server";
import { getFunctionName } from "convex/server";
import type { Value } from "convex/values";
import { useCallback, useContext } from "react";

import { api } from "@neram/convex/api";
import type { Id } from "@neram/convex/data-model";
import { QueriesEnabledContext, savedQueryKey } from "@/lib/query";
import { saveQuery } from "@/lib/saved-queries";

const PREFETCH_TTL = 15_000;
const lastPrefetched = new Map<string, number>();

type PrefetchReference = FunctionReference<"query", "public", Record<string, Value>, Value>;

export type PrefetchQuery = [PrefetchReference, Record<string, Value> | undefined];

export function usePrefetch() {
  const convex = useConvex();
  const enabled = useContext(QueriesEnabledContext);
  const scope = useParams({ strict: false }).organizationSlug ?? "_";
  return useCallback(
    (queries: Array<PrefetchQuery>) => {
      if (!enabled) {
        return;
      }
      const now = Date.now();
      const unsubscribers: Array<() => void> = [];
      for (const [query, args = {}] of queries) {
        const name = getFunctionName(query);
        const key = `${scope}:${name}:${JSON.stringify(args)}`;
        const previous = lastPrefetched.get(key);
        if (previous && now - previous < PREFETCH_TTL) {
          continue;
        }
        lastPrefetched.set(key, now);
        const watch = convex.watchQuery(query, args);
        unsubscribers.push(
          watch.onUpdate(() => {
            try {
              const value = watch.localQueryResult();
              if (value !== undefined) {
                saveQuery(savedQueryKey(scope, name, args), value);
              }
            } catch {
              // A failed query has nothing worth keeping.
            }
          }),
        );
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
    [convex, enabled, scope],
  );
}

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

export function useTaskPrefetch() {
  const prefetch = usePrefetch();
  return useCallback(
    (taskId: Id<"tasks">) => {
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
