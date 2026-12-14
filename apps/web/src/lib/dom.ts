/** The HTML element an event came from, or null for any other target. */
export function htmlElementOf(target: EventTarget | null) {
  // oxlint-disable-next-line @nkzw/no-instanceof -- DOM type guard, there's no other way to narrow an EventTarget
  return target instanceof HTMLElement ? target : null;
}

/** The DOM node an event points at, or null for any other target. */
export function nodeOf(target: EventTarget | null) {
  // oxlint-disable-next-line @nkzw/no-instanceof -- DOM type guard, there's no other way to narrow an EventTarget
  return target instanceof Node ? target : null;
}
