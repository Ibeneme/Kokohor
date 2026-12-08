import { useEffect } from "react";
import { AppState } from "react-native";
import { useDispatch, useSelector } from "react-redux";

import { useSocket } from "@/src/contexts/SocketProvider";
import { useNetwork, useReconnectSync } from "@/src/contexts/NetworkProvider";
import type { AppDispatch, RootState } from "@/src/redux/store";
import { applyNoteEvent, flushPendingNotes } from "@/src/redux/slices/notesSlice";
import { applySafetyNetEvent } from "@/src/redux/slices/safetyNet";

/**
 * Keeps Personal Notes and Safety Net in step with the server from
 * anywhere in the app (it renders nothing):
 *
 *  - applies `kokohor:notes:changed` / `kokohor:safety-net:changed`, which
 *    the server sends to the user's own room whenever a note or vault
 *    changes — e.g. a Safety Net opening drops a locked note into Notes
 *    immediately, without the screen being open or refreshed;
 *  - sends notes that were saved while offline as soon as the connection
 *    returns, when the app comes back to the foreground, and on launch.
 */
export function NotesSyncBridge() {
  const dispatch = useDispatch<AppDispatch>();
  const { socket } = useSocket();
  const { online } = useNetwork();
  const userId = useSelector((s: RootState) => s.user.user?._id);
  const pendingCount = useSelector((s: RootState) => s.notes.pending?.length || 0);

  useEffect(() => {
    if (!socket) return;
    const onNote = (event: any) => dispatch(applyNoteEvent(event));
    const onVault = (event: any) => dispatch(applySafetyNetEvent(event));
    socket.on("kokohor:notes:changed", onNote);
    socket.on("kokohor:safety-net:changed", onVault);
    return () => {
      socket.off("kokohor:notes:changed", onNote);
      socket.off("kokohor:safety-net:changed", onVault);
    };
  }, [socket, dispatch]);

  useReconnectSync("notes:pending", () => {
    dispatch(flushPendingNotes());
  });

  useEffect(() => {
    if (!userId || !online || pendingCount === 0) return;
    dispatch(flushPendingNotes());
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") dispatch(flushPendingNotes());
    });
    return () => sub.remove();
  }, [userId, online, pendingCount, dispatch]);

  return null;
}
