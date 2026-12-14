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

export const QueriesEnabledContext = createContext(true);

const PREFIX = "neram:q:";
const MAX_ENTRY = 400_000;
const GLOBAL_QUERIES = new Set(["workspaces:listMine", "users:me"]);

function storageKey(scope: string, name: string, args: unknown) {
  const scoped = GLOBAL_QUERIES.has(name) ? "_" : scope;
  return `${PREFIX}${scoped}:${name}:${JSON.stringify(args ?? {})}`;
}

function readSaved<Query extends FunctionReference<"query">>(
  key: string,
): FunctionReturnType<Query> | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return undefined;
    }
    const saved: unknown = JSON.parse(raw);
    return saved;
  } catch {
    return undefined;
  }
}

const pendingWrites = new Map<string, unknown>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;

function flushWrites() {
  flushTimer = undefined;
  for (const [key, value] of pendingWrites) {
    try {
      const raw = JSON.stringify(value);
      if (raw.length > MAX_ENTRY) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, raw);
      }
    } catch {
      clearSavedQueries();
    }
  }
  pendingWrites.clear();
}

function saveLater(key: string, value: unknown) {
  pendingWrites.set(key, value);
  flushTimer ??= setTimeout(flushWrites, 300);
}

const marked = new Set<string>();

function markOnce(name: string) {
  if (marked.has(name) || typeof performance === "undefined") {
    return;
  }
  marked.add(name);
  performance.mark(name);
}

export function clearSavedQueries() {
  pendingWrites.clear();
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // No storage, nothing to clear.
  }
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
  const key = argsKey === null ? null : storageKey(scope, name, JSON.parse(argsKey));
  const saved = useMemo(
    () => (key && typeof window !== "undefined" ? readSaved<Query>(key) : undefined),
    [key],
  );
  useEffect(() => {
    if (key && live !== undefined) {
      saveLater(key, live);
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
