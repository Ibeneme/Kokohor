import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Which feed items this person has actually had on screen, per account.
 * Drives the "Families" count on Home: an item stops counting once it has
 * been seen. Kept on the phone; capped so it never grows without limit.
 */

const MAX_IDS = 3000;
const keyFor = (userId: string) => `kokohor:seenFeed:${userId}`;

let loadedFor: string | null = null;
let seen = new Set<string>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

export async function loadSeen(userId: string): Promise<Set<string>> {
  if (loadedFor === userId) return seen;
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    const ids: string[] = raw ? JSON.parse(raw) : [];
    seen = new Set(Array.isArray(ids) ? ids : []);
  } catch {
    seen = new Set();
  }
  loadedFor = userId;
  listeners.forEach((l) => l());
  return seen;
}

export const isSeen = (id: string) => seen.has(id);
export const seenVersion = () => seen.size;

/** Marks items seen; returns true if anything new was added. */
export function markSeen(userId: string, ids: string[]): boolean {
  if (loadedFor !== userId) return false;
  let added = false;
  for (const id of ids) {
    if (id && !seen.has(id)) {
      seen.add(id);
      added = true;
    }
  }
  if (!added) return false;
  if (seen.size > MAX_IDS) {
    // Sets keep insertion order: drop the oldest.
    seen = new Set([...seen].slice(seen.size - MAX_IDS));
  }
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(keyFor(userId), JSON.stringify([...seen])).catch(() => {});
  }, 800);
  listeners.forEach((l) => l());
  return true;
}

export function subscribeSeen(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
