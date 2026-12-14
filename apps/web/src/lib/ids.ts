import type { Id, TableNames } from "@neram/convex/data-model";

/**
 * A document id from a string the app can't check: a URL param, or a
 * placeholder for an optimistic row. The backend validates real ids.
 */
export function idFromString<T extends TableNames>(value: string): Id<T> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ids are opaque strings to the client
  return value as Id<T>;
}
