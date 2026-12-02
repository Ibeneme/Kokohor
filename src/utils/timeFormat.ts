/**
 * Timestamps used across chats, Home and cards.
 *
 *   formatTimestamp   "14:05" · "Yesterday 14:05" · "Mon 14:05" · "24 Nov, 14:05" · "24 Nov 2025, 14:05"
 *   formatRelative    "now" · "5m" · then formatTimestamp (exact once older than an hour)
 *   dayLabel          "Today" · "Yesterday" · "Monday" · "24 November 2026" (chat date dividers)
 */
const toDate = (iso?: string | number | Date | null) => {
  if (iso === undefined || iso === null || iso === "") return null;
  const d = iso instanceof Date ? iso : new Date(iso);
  return isNaN(d.getTime()) ? null : d;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (d: Date) => Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000);

export const clockTime = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function isSameDay(a?: string | Date | null, b?: string | Date | null): boolean {
  const da = toDate(a);
  const db = toDate(b);
  return !!da && !!db && startOfDay(da) === startOfDay(db);
}

export function formatTimestamp(iso?: string | number | Date | null): string {
  const d = toDate(iso);
  if (!d) return "";
  const ago = daysAgo(d);
  const time = clockTime(d);
  if (ago <= 0) return time;
  if (ago === 1) return `Yesterday ${time}`;
  if (ago < 7) return `${d.toLocaleDateString([], { weekday: "short" })} ${time}`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  return `${date}, ${time}`;
}

export function formatRelative(iso?: string | number | Date | null): string {
  const d = toDate(iso);
  if (!d) return "";
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  return formatTimestamp(d);
}

export function dayLabel(iso?: string | number | Date | null): string {
  const d = toDate(iso);
  if (!d) return "";
  const ago = daysAgo(d);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return d.toLocaleDateString([], { weekday: "long" });
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}
