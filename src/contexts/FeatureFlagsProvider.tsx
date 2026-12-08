import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AppState } from "react-native";
import axiosInstance from "@/src/redux/services/axiosInstance";
import { useSocket } from "@/src/contexts/SocketProvider";

/**
 * App-wide feature toggles.
 *
 * Mirrors utils/kokohor/featureFlags.js on the server, with the same
 * fail-open rule: anything unknown, unfetched or failed reads as ENABLED.
 * Hiding a working feature because a request failed would be a worse bug
 * than briefly showing one the server will refuse.
 *
 * The server is the real gate — this only decides what the UI offers.
 */
export type FeatureKey =
  | "calls"
  | "bots"
  | "status"
  | "polls"
  | "meetings"
  | "documents"
  | "announcements"
  | "trends";

interface FeatureFlagsValue {
  features: Partial<Record<FeatureKey, boolean>>;
  isEnabled: (key: FeatureKey) => boolean;
  refresh: () => void;
  loaded: boolean;
}

const FeatureFlagsContext = createContext<FeatureFlagsValue>({
  features: {},
  isEnabled: () => true,
  refresh: () => {},
  loaded: false,
});

export function FeatureFlagsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [features, setFeatures] = useState<Partial<Record<FeatureKey, boolean>>>({});
  const [loaded, setLoaded] = useState(false);
  const { socket } = useSocket();

  const refresh = useCallback(async () => {
    try {
      const res = await axiosInstance.get("/bots/features");
      setFeatures(res.data?.features || {});
    } catch {
      // Fail open — leave whatever we had, treat unknown as enabled.
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // Live updates when an admin flips a toggle.
  useEffect(() => {
    if (!socket) return;
    const onFeatures = (p: { features?: Record<string, boolean> }) => {
      if (p?.features) setFeatures(p.features as any);
    };
    socket.on("kokohor-features", onFeatures);
    return () => {
      socket.off("kokohor-features", onFeatures);
    };
  }, [socket]);

  const isEnabled = useCallback(
    (key: FeatureKey) => features[key] !== false,
    [features]
  );

  const value = useMemo(
    () => ({ features, isEnabled, refresh, loaded }),
    [features, isEnabled, refresh, loaded]
  );

  return (
    <FeatureFlagsContext.Provider value={value}>
      {children}
    </FeatureFlagsContext.Provider>
  );
}

export function useFeatureFlags() {
  return useContext(FeatureFlagsContext);
}

/** Convenience: `const pollsOn = useFeature("polls")`. */
export function useFeature(key: FeatureKey) {
  return useFeatureFlags().isEnabled(key);
}
