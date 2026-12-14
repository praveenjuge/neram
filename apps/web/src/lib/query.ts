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

/**
 * Workspace pages read from the session's active workspace. Until the gate
 * knows the workspace in the URL is the active one, live queries wait and the
 * page shows what it saved last time instead.
 */
export const QueriesEnabledContext = createContext(true);

const PREFIX = "neram:q:";
/** Results bigger than this aren't saved; a skeleton is fine for them. */
const MAX_ENTRY = 400_000;
/** Queries whose results don't depend on the workspace in the URL. */
const GLOBAL_QUERIES = new Set(["workspaces:listMine", "users:me"]);

function storageKey(scope: string, name: string, args: unknown) {
  const scoped = GLOBAL_QUERIES.has(name) ? "_" : scope;
  return `${PREFIX}${scoped}:${name}:${JSON.stringify(args ?? {})}`;
}

/** A result `saveLater` wrote for this query earlier. */
function readSaved<Query extends FunctionReference<"query">>(
  key: string,
): FunctionReturnType<Query> | undefined {
  try {
    const raw = localStorage.getItem(key);
    // oxlint-disable-next-line typescript/no-unsafe-return -- `saveLater` wrote this from the same query's live result
    return raw === null ? undefined : JSON.parse(raw);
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
      // Storage is full: start over rather than keep stale entries.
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

/** Timing marks for the first data a page shows (see DevTools > Performance). */
function markOnce(name: string) {
  if (marked.has(name) || typeof performance === "undefined") {
    return;
  }
  marked.add(name);
  performance.mark(name);
}

/** Forget every saved result, e.g. on sign-out. */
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

/** The saved result of a query, without subscribing to it. */
export function readSavedQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: Query["_args"],
  scope = "_",
): FunctionReturnType<Query> | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  return readSaved<Query>(storageKey(scope, getFunctionName(query), args));
}

/**
 * Like Convex's `useQuery`, cached across page changes, and saved to
 * localStorage so a reload paints the last result right away while the live
 * one loads. `fresh` says whether `data` came from the server this session.
 */
export function useQueryWithStatus<Query extends FunctionReference<"query">>(
  query: Query,
  ...args: OptionalRestArgsOrSkip<Query>
): { data: FunctionReturnType<Query> | undefined; fresh: boolean } {
  const enabled = useContext(QueriesEnabledContext);
  const scope = useParams({ strict: false }).organizationSlug ?? "_";
  const skip = args[0] === "skip";
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- TypeScript needs it: "skip" can't be checked against the generic args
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

/** Convex's `usePaginatedQuery`, cached across page changes. */
export function usePaginatedQuery<Query extends PaginatedQueryReference>(
  query: Query,
  args: PaginatedQueryArgs<Query> | "skip",
  options: { initialNumItems: number },
) {
  const enabled = useContext(QueriesEnabledContext);
  return useCachedPaginatedQuery(query, enabled ? args : "skip", options);
}
