import { useParams } from "@tanstack/react-router";
import type {
  OptionalRestArgsOrSkip,
  PaginatedQueryArgs,
  PaginatedQueryReference,
} from "convex/react";
import {
  usePaginatedQuery as useCachedPaginatedQuery,
  useQuery as useCachedQuery,
} from "convex-helpers/react/cache";
import { getFunctionName } from "convex/server";
import type { FunctionReference, FunctionReturnType } from "convex/server";
import { createContext, useContext, useEffect, useMemo } from "react";

import { readSavedQuery, saveQuery, savedQueryKey } from "@/lib/saved-queries";

export { clearSavedQueries, savedQueryKey } from "@/lib/saved-queries";

export const QueriesEnabledContext = createContext(true);

function readSaved<Query extends FunctionReference<"query">>(
  key: string,
): FunctionReturnType<Query> | undefined {
  const saved = readSavedQuery(key);
  return saved;
}

const marked = new Set<string>();

function markOnce(name: string) {
  if (marked.has(name) || typeof performance === "undefined") {
    return;
  }
  marked.add(name);
  performance.mark(name);
}

export function useQueryWithStatus<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgsOrSkip<Query>
): { data: FunctionReturnType<Query> | undefined; fresh: boolean } {
  const enabled = useContext(QueriesEnabledContext);
  const scope = useParams({ strict: false }).organizationSlug ?? "_";
  const skip = args[0] === "skip";
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
  const liveArgs = (enabled && !skip ? args : ["skip"]) as OptionalRestArgsOrSkip<Query>;
  const live = useCachedQuery(query, ...liveArgs);
  const name = getFunctionName(query);
  const argsKey = skip ? null : JSON.stringify(args[0] ?? {});
  const key = argsKey === null ? null : savedQueryKey(scope, name, JSON.parse(argsKey));
  const saved = useMemo(() => (key ? readSaved<Query>(key) : undefined), [key]);
  useEffect(() => {
    if (key && live !== undefined) {
      saveQuery(key, live);
    }
  }, [key, live]);
  if (live !== undefined) {
    markOnce("neram:first-live-data");
    return { data: live, fresh: true };
  }
  if (saved !== undefined) {
    markOnce("neram:first-saved-data");
  }
  return {
    data: saved,
    fresh: false,
  };
}

export function useQuery<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgsOrSkip<Query>
): FunctionReturnType<Query> | undefined {
  return useQueryWithStatus(query, ...args).data;
}

export function usePaginatedQuery<Query extends PaginatedQueryReference>(
  query: Query,
  args: PaginatedQueryArgs<Query> | "skip",
  options: { initialNumItems: number },
) {
  const enabled = useContext(QueriesEnabledContext);
  return useCachedPaginatedQuery(query, enabled ? args : "skip", options);
}
