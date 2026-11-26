import { useCallback, useEffect, useMemo } from "react";
import { AppState } from "react-native";
import { useDispatch, useSelector, useStore } from "react-redux";
import { useRouter } from "expo-router";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { useInAppBanner } from "@/src/components/InAppBanner";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchUnreadCounts, unreadItemReceived, FeedContent } from "@/src/redux/slices/feedSlice";
import {
  fetchModeration,
  activeSnooze,
  isFamilyBlocked,
  isUserBlocked,
} from "@/src/redux/slices/moderationSlice";

/**
 * App-wide family activity (mounted once, in the tabs layout):
 *  - keeps the socket in every family's feed room,
 *  - counts new items per family for the Families list + tab badge,
 *  - shows an in-app top banner for new family chat messages,
 *  - refreshes counts on resume and loads block/snooze settings.
 */
export function useFamilyActivityTracker() {
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const router = useRouter();
  const { socket } = useSocket();
  const { showBanner } = useInAppBanner();
  const userId = useSelector((s: RootState) => s.user.user?._id);
  const families = useSelector((s: RootState) => s.family.families);
  const familyIds = useMemo(() => families.map((f) => f._id), [families]);

  useFeedSocket({ familyIds });

  const refresh = useCallback(() => {
    if (!userId) return;
    dispatch(fetchUnreadCounts());
  }, [dispatch, userId]);

  useEffect(() => {
    if (!userId) return;
    dispatch(fetchModeration());
  }, [dispatch, userId]);

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, familyIds.join(",")]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") refresh();
    });
    const interval = setInterval(refresh, 90_000);
    return () => {
      sub.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  useEffect(() => {
    if (!socket) return;
    const onCreated = (content: FeedContent) => {
      const state = store.getState();
      const me = state.user.user?._id;
      dispatch(unreadItemReceived({ content, myUserId: me }));

      // Banner only for live chat messages from others (other types arrive
      // as pushes, which the root layout already turns into banners).
      if (content?.type !== "message" || content?.meta?.toSelf) return;
      const authorId = typeof content.author === "object" ? content.author?._id : content.author;
      if (!authorId || authorId === me) return;
      const familyId = String(content.family);
      if (state.feed.activeChatFamilyId === familyId) return;
      const mod = state.moderation;
      if (
        isFamilyBlocked(mod, familyId) ||
        isUserBlocked(mod, authorId) ||
        activeSnooze(mod, "family", familyId) ||
        activeSnooze(mod, "user", authorId)
      ) {
        return;
      }
      const family = state.family.families.find((f) => f._id === familyId) as any;
      const who = typeof content.author === "object" ? content.author?.firstName || "Someone" : "Someone";
      showBanner({
        key: content._id,
        title: family?.familyName || "Family chat",
        body: `${who}: ${content.body || ""}`,
        imageUrl: family?.familyPhoto || undefined,
        onPress: () =>
          router.push({
            pathname: "/family/chat",
            params: { familyId, familyName: family?.familyName || "", focusId: content._id },
          }),
      });
    };
    socket.on("kokohor:feed:created", onCreated);
    return () => {
      socket.off("kokohor:feed:created", onCreated);
    };
  }, [socket, dispatch, store, router, showBanner]);
}
