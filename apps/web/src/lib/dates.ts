// Tasks store their due date as a plain `yyyy-MM-dd` string (what the Convex
// validator expects), so we convert to/from a Date only at the picker edge.
// Plain Intl and Date math keep date-fns out of the browser bundle.

const pad = (n: number) => String(n).padStart(2, "0");

/** A local Date as `yyyy-MM-dd`. */
export function toDueDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parse a stored `yyyy-MM-dd` value into a local Date, or undefined if unset/invalid. */
export function parseDueDate(value: string | undefined) {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!match) {
    return undefined;
  }
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : undefined;
}

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const monthDay = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/** "Mar 4, 2026" */
export function formatDate(date: Date | number) {
  return shortDate.format(date);
}

/** "Mar 4" */
export function formatMonthDay(date: Date | number) {
  return monthDay.format(date);
}

/** Render a stored due date for display, falling back to the raw value. */
export function formatDueDate(value: string | undefined) {
  const date = parseDueDate(value);
  return date ? formatDate(date) : (value ?? "");
}

function startOfDay(date: Date | number) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function calendarDaysBetween(from: Date | number, to: Date | number) {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);
}

/** Today plus `days`, as `yyyy-MM-dd`. */
export function dueDateFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDueDate(date);
}
