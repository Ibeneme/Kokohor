import NetInfo from "@react-native-community/netinfo";

import { createContent } from "@/src/redux/slices/feedSlice";
import { store } from "@/src/redux/store";
import {
  listOutbox,
  recoverInFlight,
  removeEntry,
  sortedOutbox,
  updateEntry,
  type OutboxMessage,
} from "@/src/services/outbox";

/**
 * Sends queued messages, oldest first.
 *
 * Lives outside React because draining must not depend on any screen being
 * mounted: a message queued in a family chat has to go out when the
 * network returns even if the user has since navigated to Settings.
 * Dispatching into the store directly follows the pattern already used by
 * accountSwitch.ts.
 */

export interface DrainResult {
  attempted: number;
  sent: number;
  failed: number;
  requeued: number;
  skipped: boolean;
}

/**
 * Single-flight guard.
 *
 * Reconnect events can arrive in bursts (NetInfo fires, the socket
 * reconnects, a screen regains focus), and two concurrent drains would
 * each read the same `pending` entry and send it twice. The server's
 * idempotency makes that non-destructive, but it would still mean wasted
 * requests and a confusing double-ack, so only one drain runs at a time.
 */
let draining = false;
/** Set when a drain is requested while one is already running. */
let rerunRequested = false;

/** Max send attempts before an entry is parked as `failed`. */
const MAX_ATTEMPTS = 5;

async function online(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    if (state.isConnected === false) return false;
    if (state.isInternetReachable === false) return false;
    return true;
  } catch {
    // No reading available: assume online and let the request decide.
    return true;
  }
}

/**
 * Sends one entry.
 *
 * Returns what should happen to it: `sent` (remove), `requeue` (leave
 * pending — the network went away again), or `failed` (park it with a
 * retry affordance, because the server refused it and retrying forever
 * would not help).
 */
async function sendOne(
  entry: OutboxMessage
): Promise<"sent" | "requeue" | "failed"> {
  if (entry.target !== "family") {
    // Direct messages go over the socket, which has its own delivery
    // retry; only family messages are queued here. Guarding rather than
    // asserting: an entry from a future version must not wedge the drain.
    return "failed";
  }

  await updateEntry(entry.clientTempId, {
    status: "sending",
    attempts: entry.attempts + 1,
  });

  try {
    await (store.dispatch as any)(
      createContent({
        type: "message",
        family: entry.conversationId,
        visibility: "family",
        body: entry.body,
        meta: (entry.meta as Record<string, any>) || undefined,
        // The idempotency key. If the first attempt reached the server but
        // its response was lost, the server returns the stored message
        // instead of creating a second one.
        clientTempId: entry.clientTempId,
      })
    ).unwrap();
    return "sent";
  } catch (err: any) {
    // Decide from NetInfo, not from the error text. A dropped connection
    // and a rejected message produce similar-looking failures, but one
    // should be retried forever and the other never.
    const stillOnline = await online();
    if (!stillOnline) return "requeue";
    if (entry.attempts + 1 >= MAX_ATTEMPTS) return "failed";
    // Online and it failed for some other reason — park it rather than
    // hammering the server. The user can retry by hand.
    const message =
      typeof err === "string" ? err : err?.message || "Couldn't send";
    await updateEntry(entry.clientTempId, { lastError: message });
    return "failed";
  }
}

/**
 * Drains the queue once, in chronological order.
 *
 * Order matters: messages are a conversation, and delivering the third
 * before the first would reorder what the recipient reads. So entries are
 * sent one at a time, not in parallel.
 */
export async function drainOutbox(): Promise<DrainResult> {
  if (draining) {
    rerunRequested = true;
    return { attempted: 0, sent: 0, failed: 0, requeued: 0, skipped: true };
  }
  draining = true;

  const result: DrainResult = {
    attempted: 0,
    sent: 0,
    failed: 0,
    requeued: 0,
    skipped: false,
  };

  try {
    if (!(await online())) {
      result.skipped = true;
      return result;
    }

    const all = sortedOutbox(await listOutbox());
    // `failed` entries are excluded: they are waiting on the user, and
    // re-sending them automatically is what would make a rejected message
    // retry in a loop.
    const queue = all.filter((m) => m.status === "pending");

    for (const entry of queue) {
      result.attempted += 1;
      const outcome = await sendOne(entry);

      if (outcome === "sent") {
        await removeEntry(entry.clientTempId);
        result.sent += 1;
        continue;
      }
      if (outcome === "requeue") {
        // Put it back so the next reconnect picks it up, and stop: if the
        // network has gone, the rest will fail too.
        await updateEntry(entry.clientTempId, { status: "pending" });
        result.requeued += 1;
        break;
      }
      await updateEntry(entry.clientTempId, { status: "failed" });
      result.failed += 1;
    }
    return result;
  } finally {
    draining = false;
    // A drain requested while this one was running covers entries queued
    // mid-drain, which would otherwise wait for the next reconnect.
    if (rerunRequested) {
      rerunRequested = false;
      void drainOutbox();
    }
  }
}

/**
 * Boot-time repair, then a drain.
 *
 * `recoverInFlight` returns anything left in `sending` by a kill mid-send
 * back to `pending`. Without it those entries would be visible in the
 * thread forever and never retried, because nothing else moves them.
 */
export async function startOutbox(): Promise<DrainResult> {
  await recoverInFlight();
  return drainOutbox();
}

/** Puts a failed entry back in the queue, for the manual retry button. */
export async function retryEntry(clientTempId: string): Promise<void> {
  await updateEntry(clientTempId, {
    status: "pending",
    attempts: 0,
    lastError: null,
  });
  void drainOutbox();
}
