import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * Network state, plus the reconnect fan-out.
 *
 * Screens register a refresh callback with `registerSync`. When
 * connectivity returns, every registered callback runs once, so whatever
 * the user is looking at catches up on its own — no pull-to-refresh, no
 * app restart.
 *
 * The registry is a ref, not state: registering must not re-render the
 * whole provider, and a screen mounting mid-reconnect must not be able to
 * tear the callback list while it is being walked.
 */

export type SyncFn = () => void | Promise<void>;

interface NetworkState {
  /** False only when NetInfo is sure there is no usable connection. */
  online: boolean;
  /** True once a disconnect has been seen and not yet recovered. */
  wasOffline: boolean;
  /** True while post-reconnect refreshes are in flight. */
  syncing: boolean;
  /** Epoch ms of the last successful reconnect sync, or null. */
  lastSyncAt: number | null;
  /**
   * Registers a refresh for reconnects. Returns an unsubscribe — call it
   * on unmount, or a stale closure will keep refetching for a screen that
   * is gone.
   */
  registerSync: (key: string, fn: SyncFn) => () => void;
  /** Runs every registered refresh now. */
  syncNow: () => Promise<void>;
}

const NetworkContext = createContext<NetworkState>({
  online: true,
  wasOffline: false,
  syncing: false,
  lastSyncAt: null,
  registerSync: () => () => {},
  syncNow: async () => {},
});

/**
 * NetInfo reports `isInternetReachable` as null while it is still
 * checking. Treating null as offline would flash the banner on every cold
 * start, so only an explicit false counts as offline.
 */
function isOnline(state: NetInfoState): boolean {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [wasOffline, setWasOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const syncs = useRef(new Map<string, SyncFn>());
  /** Guards against two reconnect events firing the fan-out concurrently. */
  const running = useRef(false);
  const onlineRef = useRef(true);

  const registerSync = useCallback((key: string, fn: SyncFn) => {
    syncs.current.set(key, fn);
    return () => {
      // Only delete if it is still OURS. A screen remounting fast enough to
      // register before the old instance cleans up would otherwise have its
      // fresh callback removed by the old one's unsubscribe.
      if (syncs.current.get(key) === fn) syncs.current.delete(key);
    };
  }, []);

  const syncNow = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setSyncing(true);
    try {
      // Snapshot first: a callback that registers or unregisters another
      // screen would otherwise mutate the map mid-iteration.
      const fns = Array.from(syncs.current.values());
      // allSettled, not all: one screen's failed refetch must not cancel
      // the rest. Offline-to-online is exactly when some requests fail.
      await Promise.allSettled(fns.map((fn) => Promise.resolve().then(fn)));
      setLastSyncAt(Date.now());
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const handle = (state: NetInfoState) => {
      if (cancelled) return;
      const next = isOnline(state);
      const previous = onlineRef.current;
      onlineRef.current = next;
      setOnline(next);

      if (!next) {
        setWasOffline(true);
        return;
      }
      // Transition offline -> online. Only then is a refresh warranted;
      // NetInfo also emits on changes that do not affect reachability
      // (wifi to cellular), and refetching everything on those would be
      // a data-burning surprise on a metered connection.
      if (!previous) {
        setWasOffline(false);
        void syncNow();
      }
    };

    const unsubscribe = NetInfo.addEventListener(handle);
    // Seed from the current state so a cold start offline is correct
    // immediately rather than after the first change event.
    NetInfo.fetch().then(handle).catch(() => {});

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [syncNow]);

  const value = useMemo(
    () => ({ online, wasOffline, syncing, lastSyncAt, registerSync, syncNow }),
    [online, wasOffline, syncing, lastSyncAt, registerSync, syncNow]
  );

  return (
    <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>
  );
}

export function useNetwork() {
  return useContext(NetworkContext);
}

/**
 * Registers a refresh for the lifetime of a screen.
 *
 * The callback is held in a ref so the registration does not churn on
 * every render — passing an inline arrow straight to `registerSync` would
 * re-register on each render and defeat the de-duplication.
 */
export function useReconnectSync(key: string, fn: SyncFn): void {
  const { registerSync } = useNetwork();
  const latest = useRef(fn);
  latest.current = fn;

  useEffect(() => {
    const stable: SyncFn = () => latest.current?.();
    return registerSync(key, stable);
  }, [key, registerSync]);
}
