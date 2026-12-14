const pad = (n: number) => String(n).padStart(2, "0");

export function toDueDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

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

export function formatDate(date: Date | number) {
  return shortDate.format(date);
}

export function formatMonthDay(date: Date | number) {
  return monthDay.format(date);
}

export function formatDueDate(value: string | undefined) {
  const date = parseDueDate(value);
  return date ? formatDate(date) : (value ?? "");
}

function startOfDay(date: Date | number) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function calendarDaysBetween(from: Date | number, to: Date | number) {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);
}

export function dueDateFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDueDate(date);
}
