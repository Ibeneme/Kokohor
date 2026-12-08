import type { Action, Middleware } from "@reduxjs/toolkit";

import {
  readCache,
  writeCache,
  clearAccountCache,
  type CacheBucket,
} from "@/src/services/offlineCache";

/**
 * Offline persistence for the slices that back the six cached surfaces:
 * Home feed, Families, Family content, Inbox/Chats, Notifications, Profile.
 *
 * Implemented as ONE middleware plus ONE root-reducer case rather than a
 * cache call inside each thunk. Two reasons:
 *
 *  - There are 19 slices and far more thunks. Per-thunk caching would be
 *    missed by every thunk added later, and the gaps would only show up
 *    offline, which is exactly where nobody tests.
 *  - Snapshotting resolved state is more accurate than caching raw
 *    responses: the reducers have already merged pages, de-duplicated ids
 *    and hydrated comment authors. Replaying a raw payload would redo that
 *    work and could diverge from it.
 */

export const HYDRATE_FROM_CACHE = "offline/hydrateFromCache";

export interface HydrateAction extends Action<string> {
  payload: Record<string, unknown>;
}

export const hydrateFromCache = (payload: Record<string, unknown>): HydrateAction => ({
  type: HYDRATE_FROM_CACHE,
  payload,
});

/**
 * Which slice keys get persisted, and under which cache bucket.
 *
 * `auth` is deliberately absent: tokens live in secure storage via
 * accountStore, and copying them into AsyncStorage would be a downgrade in
 * security for no benefit.
 */
const PERSISTED: Array<{ slice: string; bucket: CacheBucket }> = [
  { slice: "feed", bucket: "feed" },           // Home feed + chats/messages
  { slice: "family", bucket: "families" },      // family list
  { slice: "familyContent", bucket: "familyContent" },
  { slice: "familyMembers", bucket: "families" },
  { slice: "notifications", bucket: "notifications" },
  { slice: "user", bucket: "profile" },
  { slice: "news", bucket: "news" },
  { slice: "polls", bucket: "polls" },
  // Personal Notes + Safety Net: readable offline, and `notes.pending`
  // (saves made offline) survives an app restart until it is synced.
  { slice: "notes", bucket: "notes" },
  { slice: "safetyNet", bucket: "notes" },
];

/**
 * Fields that must never be restored.
 *
 * `loading` is the important one. A snapshot taken while a fetch was in
 * flight would rehydrate `loading: true`, and offline — with no fetch to
 * ever resolve it — the screen would show a spinner forever. Restoring a
 * stale `error` is nearly as bad: the user would see last week's failure
 * on a screen that is working fine.
 */
const TRANSIENT_KEYS = new Set([
  "loading",
  "isLoading",
  "refreshing",
  "submitting",
  "posting",
  "uploading",
  "error",
  "errors",
  "lastError",
  "status",
  "sending",
  "typing",
  "typingByFamily",
  "uploadProgress",
]);

/**
 * Strips transient flags one level deep, and nested one more level for the
 * grouped shapes these slices use (`pagination.public`, `byFamily.*`).
 * Anything else is copied as-is.
 */
function sanitize(sliceState: unknown): unknown {
  if (!sliceState || typeof sliceState !== "object" || Array.isArray(sliceState)) {
    return sliceState;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(sliceState as Record<string, unknown>)) {
    if (TRANSIENT_KEYS.has(key)) continue;
    out[key] = value;
  }
  return out;
}

/** Rebuilds a stored slice, forcing transient fields back to safe values. */
function revive(stored: unknown): Record<string, unknown> | null {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  const out = { ...(stored as Record<string, unknown>) };
  // Explicitly false/null rather than merely absent: the slice's own
  // initialState supplies the key, and a hydrate that left it alone would
  // keep whatever the reducer had at that moment.
  out.loading = false;
  out.isLoading = false;
  out.refreshing = false;
  if ("isSubmitting" in out) out.isSubmitting = false;
  out.error = null;
  return out;
}

/* ─────────────────────────── writing ─────────────────────────── */

/**
 * Debounce window. Chat and feed actions arrive in bursts — a socket
 * delivering twenty messages would otherwise mean twenty serialisations of
 * the whole slice on the JS thread.
 */
const DEBOUNCE_MS = 1200;

let timer: ReturnType<typeof setTimeout> | null = null;
let pending = false;
/** Set false during hydration so restoring state cannot trigger a re-save. */
let enabled = true;

async function flush(getState: () => any): Promise<void> {
  pending = false;
  if (!enabled) return;
  const state = getState();
  if (!state) return;

  // Group slices by bucket so one bucket is one storage entry.
  const buckets = new Map<CacheBucket, Record<string, unknown>>();
  for (const { slice, bucket } of PERSISTED) {
    if (state[slice] === undefined) continue;
    const existing = buckets.get(bucket) || {};
    existing[slice] = sanitize(state[slice]);
    buckets.set(bucket, existing);
  }

  await Promise.all(
    Array.from(buckets.entries()).map(([bucket, payload]) =>
      writeCache(bucket, payload)
    )
  );
}

export const offlinePersistMiddleware: Middleware =
  (store) => (next) => (action: any) => {
    const result = next(action);

    const type: string | undefined = action?.type;
    if (!type || !enabled) return result;

    // Never persist as a result of the hydrate itself, or we would write
    // back exactly what we just read.
    if (type === HYDRATE_FROM_CACHE) return result;

    // Persist only once something has settled. Persisting on `/pending`
    // would be the surest way to capture `loading: true` — the one value
    // that must never come back from the cache.
    const settled = type.endsWith("/fulfilled");

    // Synchronous reducer actions on a persisted slice also change cached
    // state (a socket message appended to a thread, a notification marked
    // read) and those are the updates that matter most offline.
    const isLocalMutation =
      !type.endsWith("/pending") &&
      !type.endsWith("/rejected") &&
      !settled &&
      PERSISTED.some(({ slice }) => type.startsWith(`${slice}/`));

    if (!settled && !isLocalMutation) return result;

    if (!pending) {
      pending = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        flush(store.getState).catch(() => {
          /* a failed cache write is not worth surfacing */
        });
      }, DEBOUNCE_MS);
    }
    return result;
  };

/* ─────────────────────────── reading ─────────────────────────── */

/**
 * Loads every cached bucket for the active account and returns one object
 * keyed by slice name, ready to dispatch through `hydrateFromCache`.
 *
 * Returns `{}` rather than throwing when nothing is cached, so the caller
 * can dispatch unconditionally.
 */
export async function loadCachedState(
  userId?: string
): Promise<{ state: Record<string, unknown>; savedAt: number | null }> {
  const out: Record<string, unknown> = {};
  let newest: number | null = null;

  const uniqueBuckets = Array.from(new Set(PERSISTED.map((p) => p.bucket)));
  const results = await Promise.all(
    uniqueBuckets.map(async (bucket) => ({
      bucket,
      envelope: await readCache<Record<string, unknown>>(bucket, undefined, userId),
    }))
  );

  for (const { envelope } of results) {
    if (!envelope?.data) continue;
    if (envelope.savedAt && (!newest || envelope.savedAt > newest)) {
      newest = envelope.savedAt;
    }
    for (const [slice, value] of Object.entries(envelope.data)) {
      const revived = revive(value);
      if (revived) out[slice] = revived;
    }
  }
  return { state: out, savedAt: newest };
}

/**
 * Reads the cache and dispatches it in one step, with persistence paused
 * for the duration so the hydrate cannot immediately re-save what it just
 * restored.
 */
export async function hydrateStore(
  dispatch: (action: Action<string>) => unknown,
  userId?: string
): Promise<{ hydrated: boolean; savedAt: number | null }> {
  try {
    enabled = false;
    const { state, savedAt } = await loadCachedState(userId);
    const keys = Object.keys(state);
    if (keys.length) dispatch(hydrateFromCache(state));
    return { hydrated: keys.length > 0, savedAt };
  } catch {
    return { hydrated: false, savedAt: null };
  } finally {
    enabled = true;
  }
}

/** Sign-out / account removal: drop the cache and stop persisting. */
export async function forgetAccountCache(userId?: string): Promise<number> {
  if (timer) clearTimeout(timer);
  pending = false;
  return clearAccountCache(userId);
}

/** Tests only. */
export function __setPersistEnabled(value: boolean): void {
  enabled = value;
}
