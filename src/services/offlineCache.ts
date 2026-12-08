import AsyncStorage from "@react-native-async-storage/async-storage";

import { getActiveAccountId } from "@/src/services/accountStore";

/**
 * Per-account on-device cache.
 *
 * Every key is namespaced with the active user's id, so the cache for one
 * account is unreachable from another even if a screen asks for it while
 * the wrong account is active. Account switching does not need to clear
 * anything for correctness — the keys simply don't collide — but
 * `clearAccountCache` exists for sign-out and for storage management.
 *
 * Nothing in here throws. A cache is an optimisation; if it is corrupt,
 * missing, or from an older app version, the caller gets `null` and
 * fetches from the network as it would have anyway. A cache layer that
 * can crash a screen is worse than no cache layer.
 */

const PREFIX = "kokohor:cache";

/**
 * Bump this whenever a cached shape changes incompatibly.
 *
 * Entries written by an older version are ignored rather than migrated,
 * which is what stops an app update from rehydrating a stale shape into a
 * screen that no longer understands it. This is the main defence against
 * "it only crashes for users who had the old version installed".
 */
export const CACHE_VERSION = 1;

export type CacheBucket =
  | "feed"
  | "families"
  | "familyContent"
  | "chats"
  | "notifications"
  | "profile"
  | "news"
  | "polls"
  | "notes";

export interface CacheEnvelope<T> {
  v: number;
  savedAt: number;
  data: T;
}

/**
 * Hard ceiling on a single cached entry. AsyncStorage is backed by SQLite
 * on Android, where a very large single row is slow to write and can fail
 * outright. A feed with images base64'd in would blow past this; better to
 * skip the write than to stall the UI thread on every persist.
 */
const MAX_ENTRY_BYTES = 1_500_000;

function keyFor(userId: string, bucket: CacheBucket, suffix?: string): string {
  const tail = suffix ? `:${suffix}` : "";
  return `${PREFIX}:v${CACHE_VERSION}:${userId}:${bucket}${tail}`;
}

/** Resolves the account to scope against. Null means "nobody signed in". */
async function activeUser(): Promise<string | null> {
  try {
    return await getActiveAccountId();
  } catch {
    return null;
  }
}

export async function readCache<T>(
  bucket: CacheBucket,
  suffix?: string,
  userId?: string
): Promise<CacheEnvelope<T> | null> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return null;
    const raw = await AsyncStorage.getItem(keyFor(uid, bucket, suffix));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    // A version mismatch or a hand-mangled entry is a miss, not an error.
    if (!parsed || parsed.v !== CACHE_VERSION || parsed.data === undefined) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function writeCache<T>(
  bucket: CacheBucket,
  data: T,
  suffix?: string,
  userId?: string
): Promise<boolean> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return false;
    const envelope: CacheEnvelope<T> = {
      v: CACHE_VERSION,
      savedAt: Date.now(),
      data,
    };
    const raw = JSON.stringify(envelope);
    if (raw.length > MAX_ENTRY_BYTES) {
      if (__DEV__) {
        console.warn(
          `[offlineCache] skipped ${bucket}: ${raw.length} bytes exceeds cap`
        );
      }
      return false;
    }
    await AsyncStorage.setItem(keyFor(uid, bucket, suffix), raw);
    return true;
  } catch {
    return false;
  }
}

/** Every cache key belonging to one account. */
async function keysForAccount(userId: string): Promise<string[]> {
  try {
    const all = await AsyncStorage.getAllKeys();
    const mine = `${PREFIX}:v${CACHE_VERSION}:${userId}:`;
    return all.filter((k) => k.startsWith(mine));
  } catch {
    return [];
  }
}

/** Keys from OTHER cache versions — left behind by an app update. */
async function staleVersionKeys(): Promise<string[]> {
  try {
    const all = await AsyncStorage.getAllKeys();
    const current = `${PREFIX}:v${CACHE_VERSION}:`;
    return all.filter((k) => k.startsWith(`${PREFIX}:`) && !k.startsWith(current));
  } catch {
    return [];
  }
}

/**
 * Clears one account's cached data.
 *
 * Deliberately scoped to this module's own prefix, so it cannot touch
 * saved accounts, auth tokens, unsent drafts, or anything else living in
 * AsyncStorage. Clearing the cache must never sign anyone out.
 */
export async function clearAccountCache(userId?: string): Promise<number> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return 0;
    const keys = await keysForAccount(uid);
    if (!keys.length) return 0;
    await AsyncStorage.multiRemove(keys);
    return keys.length;
  } catch {
    return 0;
  }
}

/** Clears a single bucket for one account — used by storage management. */
export async function clearBucket(
  bucket: CacheBucket,
  suffix?: string,
  userId?: string
): Promise<boolean> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return false;
    await AsyncStorage.removeItem(keyFor(uid, bucket, suffix));
    return true;
  } catch {
    return false;
  }
}

/**
 * Drops entries written by previous cache versions. Safe to call on boot:
 * those entries are unreadable by definition, so they are pure dead weight.
 */
export async function purgeStaleVersions(): Promise<number> {
  try {
    const keys = await staleVersionKeys();
    if (!keys.length) return 0;
    await AsyncStorage.multiRemove(keys);
    return keys.length;
  } catch {
    return 0;
  }
}

/** Approximate bytes used per bucket, for the storage screen. */
export async function cacheUsage(
  userId?: string
): Promise<{ total: number; byBucket: Record<string, number> }> {
  const byBucket: Record<string, number> = {};
  let total = 0;
  try {
    const uid = userId || (await activeUser());
    if (!uid) return { total: 0, byBucket };
    const keys = await keysForAccount(uid);
    const pairs = await AsyncStorage.multiGet(keys);
    for (const [key, value] of pairs) {
      const size = value ? value.length : 0;
      const bucket = key.split(":").slice(4).join(":") || "unknown";
      byBucket[bucket] = (byBucket[bucket] || 0) + size;
      total += size;
    }
  } catch {
    /* usage is informational — report what we managed to read */
  }
  return { total, byBucket };
}

/** How long ago a cached entry was written, in plain words. */
export function describeAge(savedAt?: number | null): string {
  if (!savedAt) return "not cached yet";
  const seconds = Math.max(0, Math.round((Date.now() - savedAt) / 1000));
  if (seconds < 60) return "moments ago";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
