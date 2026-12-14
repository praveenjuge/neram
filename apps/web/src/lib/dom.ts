export function htmlElementOf(target: EventTarget | null) {
  // oxlint-disable-next-line @nkzw/no-instanceof
  return target instanceof HTMLElement ? target : null;
}

export function nodeOf(target: EventTarget | null) {
  // oxlint-disable-next-line @nkzw/no-instanceof
  return target instanceof Node ? target : null;
}
