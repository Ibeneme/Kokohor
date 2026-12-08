import React, { createContext, useContext, useEffect, useState } from "react";
import { useNetwork } from "@/src/contexts/NetworkProvider";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import io, { Socket } from "socket.io-client";
import { useSelector } from "react-redux";
import { RootState } from "@/src/redux/store";
import { BASE_SOCKET } from "@/src/redux/services/config";
import { getAuthToken } from "@/src/redux/services/secureStore";

interface SocketContextValue {
  socket: Socket | null;
}

const SocketContext = createContext<SocketContextValue>({ socket: null });

export const useSocket = () => useContext(SocketContext);

/**
 * Socket options shared by every app socket (main + group-call namespace).
 *
 * Reconnection never gives up: on mobile the connection drops all the time
 * (Wi-Fi <-> mobile data, lifts, Doze). The old limit of 10 attempts left the
 * app permanently offline after ~a minute without signal — no incoming calls
 * ringed until it was restarted. `auth` is a function so every reconnect
 * re-reads the current token (server: middlewares/kokohor/socketAuth.js).
 */
export const SOCKET_OPTIONS = {
  transports: ["websocket"],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  randomizationFactor: 0.3,
  timeout: 10000,
  auth: (cb: (data: object) => void) => {
    getAuthToken()
      .then((token) => cb({ token: token || "" }))
      .catch(() => cb({}));
  },
};

/**
 * Reconnects `s` right away when the network comes back or the app returns
 * to the foreground, instead of waiting out the back-off timer. Returns an
 * unsubscribe function.
 */
export function keepSocketAlive(s: Socket) {
  const kick = () => {
    if (s.connected) return;
    // Restart the attempt now (also resets the back-off delay).
    s.disconnect();
    s.connect();
  };
  let wasOnline: boolean | null = null;
  let wasType: string | null = null;
  const netSub = NetInfo.addEventListener((st: any) => {
    const online = !!st.isConnected && st.isInternetReachable !== false;
    if (online && wasOnline === false) {
      kick(); // network came back
    } else if (online && wasType && st.type !== wasType && s.connected) {
      // Wi-Fi <-> mobile data: the old TCP connection is dead but the
      // client would only notice after the ping timeout (~45s). Reconnect now.
      s.disconnect();
      s.connect();
    }
    wasOnline = online;
    if (online) wasType = st.type;
  });
  const appSub = AppState.addEventListener("change", (st: string) => {
    if (st === "active" && !s.connected) kick();
  });
  return () => {
    netSub();
    appSub.remove();
  };
}

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const { online } = useNetwork();
  const { user } = useSelector((state: RootState) => state.user);
  const userId = user?._id;

  useEffect(() => {
    if (!userId) return;

    const s = io(BASE_SOCKET, SOCKET_OPTIONS as any);
    setSocket(s);

    // Every (re)connect re-joins this user's personal room on the server —
    // that room is where incoming calls and chat events are delivered.
    s.on("connect", () => {
      console.log("✅ Socket connected:", s.id);
      s.emit("register_user", { userId });
    });
    s.on("disconnect", (reason: string) => {
      console.log("🔌 Socket disconnected:", reason);
      // "io server disconnect" = server kicked us (e.g. token refresh): the
      // client won't retry on its own in that case.
      if (reason === "io server disconnect") setTimeout(() => s.connect(), 1000);
    });

    const stopKeepAlive = keepSocketAlive(s);

    return () => {
      stopKeepAlive();
      s.disconnect();
      setSocket(null);
    };
  }, [userId]);

  /**
   * Reconnect the moment the network comes back.
   *
   * Socket.IO's own backoff can sit in a long wait after a spell offline,
   * so the app would appear connected while the socket was still counting
   * down. NetInfo knows sooner than the backoff timer does, so nudge it.
   *
   * `connect()` on an already-connected socket is a no-op, which makes
   * this safe to call on any transition.
   */
  useEffect(() => {
    if (!socket) return;
    if (!online) return;
    if (socket.connected) return;
    socket.connect();
  }, [online, socket]);

  return (
    <SocketContext.Provider value={{ socket }}>
      {children}
    </SocketContext.Provider>
  );
};
