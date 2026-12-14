import type { Id, TableNames } from "@neram/convex/data-model";

const PLACEHOLDER_PREFIX = "optimistic-";

export function isId<T extends TableNames>(value: string): value is Id<T> {
  return value.length > 0;
}

export function toId<T extends TableNames>(value: string): Id<T> {
  if (!isId<T>(value)) {
    throw new Error("Expected an id, got an empty string");
  }
  return value;
}

export function placeholderId<T extends TableNames>(): Id<T> {
  return toId<T>(`${PLACEHOLDER_PREFIX}${crypto.randomUUID()}`);
}

export function isPlaceholderId(id: string) {
  return id.startsWith(PLACEHOLDER_PREFIX);
}
