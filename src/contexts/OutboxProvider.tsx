import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSelector } from "react-redux";

import type { RootState } from "@/src/redux/store";

import { useNetwork, useReconnectSync } from "@/src/contexts/NetworkProvider";
import {
  canQueue,
  countsByConversation,
  enqueue,
  forConversation,
  latestByConversation,
  listOutbox,
  newClientTempId,
  removeEntry,
  subscribeOutbox,
  type OutboxMessage,
} from "@/src/services/outbox";
import { drainOutbox, retryEntry, startOutbox } from "@/src/services/outboxDrain";

/**
 * Exposes the outbox to the UI and drives the drain.
 *
 * The queue itself lives in AsyncStorage (src/services/outbox.ts) and the
 * sending in src/services/outboxDrain.ts; this is the thin React layer
 * that keeps a copy in state so threads and the Inbox re-render the moment
 * something is queued or sent.
 */

interface OutboxState {
  /** Everything currently queued for the active account. */
  queue: OutboxMessage[];
  /** conversationId -> number waiting, for Inbox badges. */
  counts: Record<string, number>;
  /** conversationId -> newest queued entry, for Inbox preview lines. */
  latest: Record<string, OutboxMessage>;
  /** Entries for one conversation, oldest first. */
  forChat: (conversationId: string) => OutboxMessage[];
  /**
   * Queues a family message. Returns the clientTempId, or null when the
   * payload cannot be queued (media — see `canQueue`).
   */
  queueFamilyMessage: (args: {
    familyId: string;
    body: string;
    meta?: Record<string, unknown> | null;
  }) => Promise<string | null>;
  /** Re-queues a failed entry and kicks the drain. */
  retry: (clientTempId: string) => Promise<void>;
  /** Discards an entry without sending it. */
  discard: (clientTempId: string) => Promise<void>;
  /** Attempts a drain now. */
  flush: () => Promise<void>;
}

const OutboxContext = createContext<OutboxState>({
  queue: [],
  counts: {},
  latest: {},
  forChat: () => [],
  queueFamilyMessage: async () => null,
  retry: async () => {},
  discard: async () => {},
  flush: async () => {},
});

export function OutboxProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<OutboxMessage[]>([]);
  const { online } = useNetwork();
  const activeUserId = useSelector(
    (state: RootState) => state.user?.user?._id
  );

  // Mirror the stored queue into state. The store emits on every mutation,
  // so the UI updates without polling or a storage read per render.
  useEffect(() => {
    let alive = true;
    const unsubscribe = subscribeOutbox((items) => {
      if (alive) setQueue(items);
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  /**
   * Loads the queue for whichever account is active, and repairs anything
   * stranded in `sending` by a kill mid-send.
   *
   * Keyed on the signed-in user id so an account switch reloads rather
   * than showing the previous account's queue: the store is scoped per
   * account, but this React copy is not, and without the reload the old
   * array would stay on screen until the next mutation.
   */
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!activeUserId) {
        // Signed out: show nothing rather than the last account's queue.
        if (alive) setQueue([]);
        return;
      }
      // Safe on a cold start offline — the drain checks NetInfo and skips
      // rather than burning an attempt on every entry.
      await startOutbox().catch(() => null);
      const items = await listOutbox().catch(() => []);
      if (alive) setQueue(items);
    })();
    return () => {
      alive = false;
    };
  }, [activeUserId]);

  // Drain when connectivity returns. Registered through NetworkProvider so
  // it uses the same offline->online transition as the data refreshes,
  // rather than a second listener that could disagree with it.
  useReconnectSync("outbox", () => {
    void drainOutbox();
  });

  // Also try when the socket/API is already up and something is waiting —
  // covers a message queued during a brief blip that resolved before any
  // reconnect event fired.
  useEffect(() => {
    if (!online) return;
    if (!queue.some((m) => m.status === "pending")) return;
    void drainOutbox();
    // Intentionally keyed on `online` and the presence of pending work
    // only; `queue` identity changes on every mutation and would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, queue.some((m) => m.status === "pending")]);

  const queueFamilyMessage = useCallback(
    async ({
      familyId,
      body,
      meta,
    }: {
      familyId: string;
      body: string;
      meta?: Record<string, unknown> | null;
    }) => {
      if (!canQueue({ body })) return null;
      const clientTempId = newClientTempId();
      await enqueue({
        clientTempId,
        conversationId: familyId,
        target: "family",
        body: body.trim(),
        meta: meta ?? null,
      });
      // Try immediately. If offline the drain skips and the entry waits,
      // which is the same path a failed send takes.
      void drainOutbox();
      return clientTempId;
    },
    []
  );

  const retry = useCallback(async (clientTempId: string) => {
    await retryEntry(clientTempId);
  }, []);

  const discard = useCallback(async (clientTempId: string) => {
    await removeEntry(clientTempId);
  }, []);

  const flush = useCallback(async () => {
    await drainOutbox();
  }, []);

  const counts = useMemo(() => countsByConversation(queue), [queue]);
  const latest = useMemo(() => latestByConversation(queue), [queue]);

  const forChat = useCallback(
    (conversationId: string) => forConversation(queue, conversationId),
    [queue]
  );

  const value = useMemo(
    () => ({
      queue,
      counts,
      latest,
      forChat,
      queueFamilyMessage,
      retry,
      discard,
      flush,
    }),
    [queue, counts, latest, forChat, queueFamilyMessage, retry, discard, flush]
  );

  return (
    <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>
  );
}

export function useOutbox() {
  return useContext(OutboxContext);
}
