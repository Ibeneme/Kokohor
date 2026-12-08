import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Persistent search history, scoped per account.
 *
 * Stored under a per-user key so switching accounts (see accountStore.ts)
 * shows that account's own history rather than the previous one's — the
 * same isolation the rest of the multi-account work follows.
 *
 * Nothing here expires or self-prunes by age: history survives restarts and
 * sign-outs until the user clears it, which is the whole point. The only
 * automatic trimming is the newest-N cap below, which exists so the list
 * stays readable and the stored blob stays small.
 */

const KEY_PREFIX = "kokohor:searchHistory:";
const MAX_ENTRIES = 50;

export interface SearchHistoryEntry {
  /** The query as the user typed it (trimmed). */
  query: string;
  /** Last time this term was searched, ms since epoch. */
  at: number;
}

function keyFor(userId?: string | null) {
  // A signed-out session still gets a stable bucket rather than writing
  // into another account's history.
  return `${KEY_PREFIX}${userId || "anonymous"}`;
}

export async function loadSearchHistory(
  userId?: string | null
): Promise<SearchHistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is SearchHistoryEntry =>
          e && typeof e.query === "string" && typeof e.at === "number"
      )
      .sort((a, b) => b.at - a.at);
  } catch {
    // Corrupt or unreadable storage must never break search itself.
    return [];
  }
}

/**
 * Records a search. A repeat of an existing term moves it to the top and
 * updates its timestamp rather than creating a second entry, so the list
 * reads as "recent searches" and not a log.
 */
export async function addSearchTerm(
  query: string,
  userId?: string | null
): Promise<SearchHistoryEntry[]> {
  const term = String(query || "").trim();
  // One-character queries are almost always mid-typing, not a search.
  if (term.length < 2) return loadSearchHistory(userId);

  const existing = await loadSearchHistory(userId);
  const lower = term.toLowerCase();
  const withoutDupe = existing.filter((e) => e.query.toLowerCase() !== lower);
  const next = [{ query: term, at: Date.now() }, ...withoutDupe].slice(
    0,
    MAX_ENTRIES
  );

  try {
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    // Losing a history write is not worth surfacing to the user.
  }
  return next;
}

/** Removes one term. Used by the ✕ on each row. */
export async function removeSearchTerm(
  query: string,
  userId?: string | null
): Promise<SearchHistoryEntry[]> {
  const existing = await loadSearchHistory(userId);
  const lower = String(query || "").trim().toLowerCase();
  const next = existing.filter((e) => e.query.toLowerCase() !== lower);
  try {
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    /* best effort */
  }
  return next;
}

/** Clears everything for this account. Only ever called from "Clear all". */
export async function clearSearchHistory(
  userId?: string | null
): Promise<void> {
  try {
    await AsyncStorage.removeItem(keyFor(userId));
  } catch {
    /* best effort */
  }
}
