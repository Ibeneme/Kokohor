import AsyncStorage from "@react-native-async-storage/async-storage";

import { getActiveAccountId } from "@/src/services/accountStore";

/**
 * Durable outbox for messages composed while offline, or whose send failed
 * on the network.
 *
 * Deliberately separate from unsent drafts. A draft is text the user has
 * not chosen to send and which belongs to one input box; an outbox entry
 * is a message they HAVE sent, which the app owes them delivery of.
 * Clearing caches or drafts must never drop one, and the two have
 * different lifetimes, so they get different keys.
 *
 * Scoped per account, like the rest of the cache: `kokohor:outbox:v1:<uid>`.
 * One JSON array per account rather than a key per message — the queue is
 * small (tens of entries at most), and a single read gives the whole queue
 * in chronological order for the drain, with no multi-key consistency to
 * worry about.
 *
 * Nothing here throws. A failure to persist must not lose the user's
 * message from the UI, and a failure to read must not block sending.
 */

const PREFIX = "kokohor:outbox";
const VERSION = 1;

export type OutboxStatus = "pending" | "sending" | "failed";

/** What kind of conversation an entry belongs to. */
export type OutboxTarget = "family" | "dm";

export interface OutboxMessage {
  /** Client-generated, stable across retries. The idempotency key. */
  clientTempId: string;
  /** Which conversation this belongs to: family id, or DM room uuid. */
  conversationId: string;
  target: OutboxTarget;
  /** Message body. Media sends are not queued — see `canQueue` below. */
  body: string;
  /** Epoch ms at the moment the user pressed send. Drain order. */
  createdAt: number;
  status: OutboxStatus;
  /** How many send attempts have been made. */
  attempts: number;
  /** Last failure, for the retry affordance. Null while pending. */
  lastError?: string | null;
  /** Extra fields the send needs (e.g. `{ toSelf: true }`). */
  meta?: Record<string, unknown> | null;
}

function keyFor(userId: string): string {
  return `${PREFIX}:v${VERSION}:${userId}`;
}

async function activeUser(): Promise<string | null> {
  try {
    return await getActiveAccountId();
  } catch {
    return null;
  }
}

/**
 * A client id with enough entropy that two devices cannot realistically
 * mint the same one. The server scopes uniqueness to (author, clientTempId)
 * as well, so a collision across users is impossible by construction, but
 * a collision within one account would silently drop a message.
 */
export function newClientTempId(): string {
  const rand = () => Math.random().toString(36).slice(2, 10);
  return `otb_${Date.now().toString(36)}_${rand()}${rand()}`;
}

async function readAll(userId?: string): Promise<OutboxMessage[]> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return [];
    const raw = await AsyncStorage.getItem(keyFor(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Drop anything malformed rather than letting it poison the drain.
    return parsed.filter(
      (m): m is OutboxMessage =>
        !!m &&
        typeof m.clientTempId === "string" &&
        typeof m.conversationId === "string" &&
        typeof m.body === "string" &&
        typeof m.createdAt === "number"
    );
  } catch {
    return [];
  }
}

async function writeAll(items: OutboxMessage[], userId?: string): Promise<boolean> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return false;
    await AsyncStorage.setItem(keyFor(uid), JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

/**
 * Serialises every read-modify-write on the queue.
 *
 * Two callers mutating concurrently would otherwise both read the same
 * array, both write, and the second would erase the first's change —
 * losing a message or resurrecting a sent one. Every mutation below goes
 * through here, so they apply one at a time.
 */
let chain: Promise<unknown> = Promise.resolve();

function serialise<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  // Keep the chain alive even if this link rejects.
  chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/* ─────────────────────────── listeners ─────────────────────────── */

type Listener = (items: OutboxMessage[]) => void;
const listeners = new Set<Listener>();

/**
 * Subscribes to queue changes. The UI needs to react immediately — a
 * queued message has to appear in the thread the instant it is queued,
 * not after a storage round-trip on the next render.
 */
export function subscribeOutbox(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function emit(items: OutboxMessage[]): void {
  for (const fn of Array.from(listeners)) {
    try {
      fn(items);
    } catch {
      // A throwing subscriber must not break the queue.
    }
  }
}

/* ─────────────────────────── operations ─────────────────────────── */

export function listOutbox(userId?: string): Promise<OutboxMessage[]> {
  return readAll(userId);
}

/** Chronological, oldest first — the order the drain must send in. */
export function sortedOutbox(items: OutboxMessage[]): OutboxMessage[] {
  return [...items].sort((a, b) => a.createdAt - b.createdAt);
}

export function enqueue(
  entry: Omit<OutboxMessage, "status" | "attempts" | "createdAt"> &
    Partial<Pick<OutboxMessage, "createdAt">>
): Promise<OutboxMessage[]> {
  return serialise(async () => {
    const items = await readAll();
    // Guard against a double-tap on send producing two identical entries.
    if (items.some((m) => m.clientTempId === entry.clientTempId)) {
      emit(items);
      return items;
    }
    const next: OutboxMessage[] = [
      ...items,
      {
        ...entry,
        createdAt: entry.createdAt ?? Date.now(),
        status: "pending",
        attempts: 0,
        lastError: null,
      },
    ];
    await writeAll(next);
    emit(next);
    return next;
  });
}

export function updateEntry(
  clientTempId: string,
  patch: Partial<OutboxMessage>
): Promise<OutboxMessage[]> {
  return serialise(async () => {
    const items = await readAll();
    const next = items.map((m) =>
      m.clientTempId === clientTempId ? { ...m, ...patch } : m
    );
    await writeAll(next);
    emit(next);
    return next;
  });
}

/** Removes an entry — on successful send, or when the user discards it. */
export function removeEntry(clientTempId: string): Promise<OutboxMessage[]> {
  return serialise(async () => {
    const items = await readAll();
    const next = items.filter((m) => m.clientTempId !== clientTempId);
    await writeAll(next);
    emit(next);
    return next;
  });
}

/**
 * Returns any entry stuck in `sending` to `pending`.
 *
 * Call on boot. An entry is marked `sending` immediately before the
 * request goes out; if the app is killed mid-flight, nothing would ever
 * move it back and the message would sit in the queue forever, visible but
 * never sent. Re-sending is safe — that is exactly what clientTempId is
 * for, and the server returns the existing message rather than duplicating.
 */
export function recoverInFlight(): Promise<OutboxMessage[]> {
  return serialise(async () => {
    const items = await readAll();
    let changed = false;
    const next = items.map((m) => {
      if (m.status !== "sending") return m;
      changed = true;
      return { ...m, status: "pending" as OutboxStatus };
    });
    if (changed) {
      await writeAll(next);
      emit(next);
    }
    return next;
  });
}

/** Everything waiting for one conversation, in send order. */
export function forConversation(
  items: OutboxMessage[],
  conversationId: string
): OutboxMessage[] {
  return sortedOutbox(items.filter((m) => m.conversationId === conversationId));
}

/** Conversation id -> how many are waiting, for the Inbox badges. */
export function countsByConversation(
  items: OutboxMessage[]
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of items) {
    out[m.conversationId] = (out[m.conversationId] || 0) + 1;
  }
  return out;
}

/** The newest queued entry per conversation, for an Inbox preview line. */
export function latestByConversation(
  items: OutboxMessage[]
): Record<string, OutboxMessage> {
  const out: Record<string, OutboxMessage> = {};
  for (const m of items) {
    const current = out[m.conversationId];
    if (!current || m.createdAt > current.createdAt) out[m.conversationId] = m;
  }
  return out;
}

/**
 * Clears one account's queue. Only for sign-out or an explicit "discard
 * all" — never as part of cache clearing, which must leave undelivered
 * messages alone.
 */
export async function clearOutbox(userId?: string): Promise<boolean> {
  try {
    const uid = userId || (await activeUser());
    if (!uid) return false;
    await AsyncStorage.removeItem(keyFor(uid));
    emit([]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Media sends are not queued.
 *
 * An image or voice note lives at a local file URI that may be gone by the
 * time the network returns (the OS clears caches, the user deletes the
 * photo), so a queued media send could become undeliverable in a way the
 * user cannot fix or understand. Text is self-contained and always
 * sendable later, so only text is queued; media sends still fail in the
 * moment, visibly, which is the honest outcome.
 */
export function canQueue(payload: {
  body?: string;
  hasMedia?: boolean;
}): boolean {
  if (payload.hasMedia) return false;
  return !!payload.body && payload.body.trim().length > 0;
}
