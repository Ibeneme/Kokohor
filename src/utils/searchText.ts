import type { FeedContent } from "@/src/redux/slices/feedSlice";

/** Lower-cased, accent-free, whitespace-collapsed text for matching. */
export function normalizeSearch(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Every search word must appear somewhere in the text (any order). */
export function matchesQuery(haystack: string, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  const text = normalizeSearch(haystack);
  return q.split(" ").every((word) => text.includes(word));
}

const personName = (p: any): string =>
  p && typeof p === "object" ? [p.firstName, p.lastName].filter(Boolean).join(" ") : "";

/** Collects the short string values inside a content item's `meta` (poll
 * options, campaign titles, dates, ...) without walking huge payloads. */
function metaStrings(meta: any, depth = 0, out: string[] = []): string[] {
  if (!meta || depth > 3 || out.length > 60) return out;
  if (typeof meta === "string") {
    if (meta.length <= 300 && !/^https?:\/\//i.test(meta) && !/^[a-f0-9]{24}$/i.test(meta)) out.push(meta);
    return out;
  }
  if (typeof meta === "number") return out;
  if (Array.isArray(meta)) {
    meta.forEach((m) => metaStrings(m, depth + 1, out));
    return out;
  }
  if (typeof meta === "object") {
    Object.values(meta).forEach((v) => metaStrings(v, depth + 1, out));
  }
  return out;
}

/** All searchable text of a feed / family-chat item. */
export function feedContentSearchText(
  item: FeedContent,
  extra: (string | undefined | null)[] = []
): string {
  return [
    item.title,
    item.body,
    personName(item.author),
    personName(item.originalAuthor),
    String(item.type || "").replace(/_/g, " "),
    ...(item.comments || []).map((c: any) => `${c?.text || ""} ${personName(c?.user)}`),
    ...metaStrings(item.meta),
    ...extra,
  ]
    .filter(Boolean)
    .join(" \n ");
}
