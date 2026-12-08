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
 * Whether calling is switched on, app-wide.
 *
 * The server is the authority — every call entry point is gated there, so
 * this only decides whether the UI is shown. Hiding a button the server
 * would refuse anyway is a courtesy, not the security boundary.
 *
 * Three ways the value stays current:
 *   - fetched on mount,
 *   - refreshed when the app returns to the foreground,
 *   - pushed over the socket the instant an admin flips it, so an open app
 *     updates without a restart.
 *
 * Defaults to ENABLED. If the request fails, hiding the call button would
 * be a worse failure than showing one that might be refused.
 */
interface CallAvailability {
  callsEnabled: boolean;
  disabledMessage: string;
  refresh: () => void;
}

const DEFAULT_MESSAGE =
  "Calling is temporarily unavailable. Please try again later.";

const CallAvailabilityContext = createContext<CallAvailability>({
  callsEnabled: true,
  disabledMessage: DEFAULT_MESSAGE,
  refresh: () => {},
});

export function CallAvailabilityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [callsEnabled, setCallsEnabled] = useState(true);
  const [disabledMessage, setDisabledMessage] = useState(DEFAULT_MESSAGE);
  const { socket } = useSocket();

  const refresh = useCallback(async () => {
    try {
      const res = await axiosInstance.get("/bots/call-settings");
      setCallsEnabled(res.data?.callsEnabled !== false);
      if (res.data?.message) setDisabledMessage(res.data.message);
    } catch {
      // Fail open, deliberately — see the note above.
      setCallsEnabled(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // Live updates when an admin toggles it.
  useEffect(() => {
    if (!socket) return;
    const onChange = (p: { callsEnabled?: boolean; message?: string }) => {
      if (typeof p?.callsEnabled === "boolean") setCallsEnabled(p.callsEnabled);
      if (p?.message) setDisabledMessage(p.message);
    };
    const onDisabled = (p: { message?: string }) => {
      setCallsEnabled(false);
      if (p?.message) setDisabledMessage(p.message);
    };
    socket.on("kokohor-call-settings", onChange);
    socket.on("kokohor-calls-disabled", onDisabled);
    return () => {
      socket.off("kokohor-call-settings", onChange);
      socket.off("kokohor-calls-disabled", onDisabled);
    };
  }, [socket]);

  const value = useMemo(
    () => ({ callsEnabled, disabledMessage, refresh }),
    [callsEnabled, disabledMessage, refresh]
  );

  return (
    <CallAvailabilityContext.Provider value={value}>
      {children}
    </CallAvailabilityContext.Provider>
  );
}

export function useCallAvailability() {
  return useContext(CallAvailabilityContext);
}
