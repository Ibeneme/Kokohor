import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { matchesQuery, normalizeSearch } from "@/src/utils/searchText";

/**
 * Find-in-chat: search the loaded messages, step through the matches with
 * up/down, and tell the screen which row to scroll to and highlight.
 *
 * `rows` is the list exactly as the FlatList renders it (so the returned
 * index can go straight into scrollToIndex). `textOf` returns a row's
 * searchable text, or null for rows that can't match (date separators, ...).
 *
 * Matches are in list order (oldest → newest). Opening a search starts on
 * the newest match, like WhatsApp; "previous" goes to older messages.
 */
export function useChatSearch<T>(
  rows: T[],
  textOf: (row: T) => string | null,
  idOf: (row: T) => string
) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const q = normalizeSearch(query);

  const matches = useMemo(() => {
    if (!open || !q) return [] as { id: string; index: number }[];
    const out: { id: string; index: number }[] = [];
    rows.forEach((row, index) => {
      const text = textOf(row);
      if (text && matchesQuery(text, q)) out.push({ id: idOf(row), index });
    });
    return out;
    // textOf / idOf are expected to be stable enough; rows + query drive it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, open]);

  // New query → jump to the newest match.
  const lastQ = useRef("");
  useEffect(() => {
    if (q !== lastQ.current) {
      lastQ.current = q;
      setActive(Math.max(matches.length - 1, 0));
    } else if (active >= matches.length) {
      setActive(Math.max(matches.length - 1, 0));
    }
  }, [q, matches.length, active]);

  const prev = useCallback(() => {
    if (!matches.length) return;
    setActive((i: number) => (i - 1 + matches.length) % matches.length);
  }, [matches.length]);

  const next = useCallback(() => {
    if (!matches.length) return;
    setActive((i: number) => (i + 1) % matches.length);
  }, [matches.length]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  const current = matches[active] || null;
  const matchIds = useMemo(() => new Set(matches.map((m: { id: string }) => m.id)), [matches]);

  return {
    open,
    openSearch: () => setOpen(true),
    close,
    query,
    setQuery,
    matches,
    matchIds,
    activeIndex: current ? active : 0,
    activeId: current?.id ?? null,
    activeRowIndex: current?.index ?? null,
    prev,
    next,
  };
}

/** Splits `text` into plain and matching parts for highlighting. */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const words = normalizeSearch(query)
    .split(" ")
    .filter((w) => w.length > 0)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!text || !words.length) return [{ text: text || "", hit: false }];
  const re = new RegExp(`(${words.join("|")})`, "gi");
  const out: { text: string; hit: boolean }[] = [];
  let last = 0;
  text.replace(re, (m, _g, offset: number) => {
    if (offset > last) out.push({ text: text.slice(last, offset), hit: false });
    out.push({ text: m, hit: true });
    last = offset + m.length;
    return m;
  });
  if (last < text.length) out.push({ text: text.slice(last), hit: false });
  return out;
}
