import { useEffect } from "react";
import { useDispatch } from "react-redux";
import { useSocket } from "@/src/contexts/SocketProvider";
import { AppDispatch } from "@/src/redux/store";
import { gamificationBalanceReceived } from "@/src/redux/slices/gamificationSlice";

/**
 * Listens for `kokohor:gamification:update`, pushed by
 * services/kokohor/gamificationService.js's `award()` to the current
 * user's own `user:<id>` room (the same personal room the existing
 * `register_user` handler already joins every socket to — no extra join
 * call needed here, unlike the feed's public/family rooms).
 *
 * Mount once near the app root (or on any screen that shows a star/credit
 * balance) so milestones update live instead of requiring a manual re-fetch
 * of /gamification/balance.
 */
export function useGamificationSocket() {
  const { socket } = useSocket();
  const dispatch = useDispatch<AppDispatch>();

  useEffect(() => {
    if (!socket) return;

    const onUpdate = (payload: {
      userId: string;
      stars: number;
      credits: number;
      lastAction: string;
    }) => {
      dispatch(
        gamificationBalanceReceived({
          userId: payload.userId,
          stars: payload.stars,
          credits: payload.credits,
        })
      );
    };

    socket.on("kokohor:gamification:update", onUpdate);
    return () => {
      socket.off("kokohor:gamification:update", onUpdate);
    };
  }, [socket, dispatch]);
}
