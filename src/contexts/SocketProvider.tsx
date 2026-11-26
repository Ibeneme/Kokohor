import React, { createContext, useContext, useEffect, useState } from "react";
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

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const { user } = useSelector((state: RootState) => state.user);
  const userId = user?._id;

  useEffect(() => {
    if (!userId) return;

    // The server authenticates kokohor socket events with the same JWT as
    // the API (middlewares/kokohor/socketAuth.js). `auth` is a function so
    // every reconnect re-reads the current token.
    const s = io(BASE_SOCKET, {
      transports: ["websocket"],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      auth: (cb: (data: object) => void) => {
        getAuthToken()
          .then((token) => cb({ token: token || "" }))
          .catch(() => cb({}));
      },
    });

    setSocket(s);

    s.on("connect", () => {
      console.log("✅ Socket connected:", s.id);
      s.emit("register_user", { userId });
    });


    return () => {
      s.disconnect();
    };
  }, [userId]);

  return (
    <SocketContext.Provider value={{ socket }}>
      {children}
    </SocketContext.Provider>
  );
};
