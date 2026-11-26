import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSocket } from "@/src/contexts/SocketProvider";
import { RootState, AppDispatch } from "@/src/redux/store";
import {
  feedItemReceived,
  feedItemUpdated,
  feedItemDeleted,
  feedCommentReceived,
  feedCommentRemoved,
  feedReactionReceived,
  FeedContent,
  FeedComment,
  ReactionType,
} from "@/src/redux/slices/feedSlice";

type FeedSocketArgs = {
  /** Join the public feed room (kokohor:public). */
  public?: boolean;
  /** Join one family-feed room per id (kokohor:family:<id>) — e.g. every
   * family the signed-in user belongs to, for a combined Home feed, or a
   * single id for a single family's feed screen. */
  familyIds?: string[];
};

/**
 * Joins the right kokohor feed room(s) and reconciles every
 * `kokohor:feed:*` event (sockets/kokohor/feedSocket.js for the room
 * join/leave handlers; controllers/kokohor/unifiedContentController.js for
 * what actually broadcasts each event) into feedSlice, so real-time updates
 * and this screen's own optimistic REST calls land in the same normalized
 * store instead of drifting apart or duplicating cards.
 *
 * Listeners are registered once per socket instance; room joins/leaves are
 * diffed independently so a changing `familyIds` list (e.g. the family
 * directory still loading) only joins/leaves the rooms that actually
 * changed, never re-subscribes the whole screen.
 */
// Room membership is shared by every screen using this hook (Home, the tab
// layout's unread tracker, a family chat...), so rooms are ref-counted:
// one screen leaving a family must not pull the others out of its room.
const familyRoomRefs = new Map<string, number>();
let publicRoomRefs = 0;
let lastUserId: string | undefined;

function retainFamily(socket: any, familyId: string, userId: string) {
  const n = familyRoomRefs.get(familyId) || 0;
  familyRoomRefs.set(familyId, n + 1);
  if (n === 0) socket.emit("kokohor:feed:join-family", { familyId, userId });
}
function releaseFamily(socket: any, familyId: string) {
  const n = familyRoomRefs.get(familyId) || 0;
  if (n <= 1) {
    familyRoomRefs.delete(familyId);
    socket.emit("kokohor:feed:leave-family", { familyId });
  } else {
    familyRoomRefs.set(familyId, n - 1);
  }
}

export function useFeedSocket(args: FeedSocketArgs) {
  const { socket } = useSocket();
  const dispatch = useDispatch<AppDispatch>();
  const userId = useSelector((state: RootState) => state.user.user?._id);

  const wantPublic = !!args.public;
  const familyIds = args.familyIds || [];
  const familyIdsKey = familyIds.join(",");

  const joinedFamilyRoomsRef = useRef<Set<string>>(new Set());
  const latestArgsRef = useRef<{ public: boolean; familyIds: string[] }>({
    public: wantPublic,
    familyIds,
  });
  latestArgsRef.current = { public: wantPublic, familyIds };

  // --- Event listeners: registered once per socket, independent of which
  // rooms are currently joined (the events themselves carry enough info —
  // contentId/family — for the reducers to route them correctly). ---
  useEffect(() => {
    if (!socket) return;

    const onCreated = (content: FeedContent) => dispatch(feedItemReceived(content));
    const onUpdated = (content: FeedContent) => dispatch(feedItemUpdated(content));
    const onDeleted = (payload: { _id: string; family?: string; familyGroupIds?: string[] }) =>
      dispatch(feedItemDeleted(payload));
    const onComment = (payload: { contentId: string; comment: FeedComment }) =>
      dispatch(feedCommentReceived(payload));
    const onCommentDeleted = (payload: { contentId: string; commentId: string }) =>
      dispatch(feedCommentRemoved(payload));
    const onReaction = (payload: {
      contentId: string;
      userId: string;
      type: ReactionType;
      action: "added" | "removed" | "changed";
    }) => dispatch(feedReactionReceived(payload));
    const onError = (payload: { message: string }) =>
      console.warn("[useFeedSocket] server error:", payload?.message);

    socket.on("kokohor:feed:created", onCreated);
    socket.on("kokohor:feed:updated", onUpdated);
    socket.on("kokohor:feed:deleted", onDeleted);
    socket.on("kokohor:feed:comment", onComment);
    socket.on("kokohor:feed:comment-deleted", onCommentDeleted);
    socket.on("kokohor:feed:reaction", onReaction);
    socket.on("kokohor:feed:error", onError);

    // A reconnect drops every room on the server side — rejoin everything
    // currently retained. (socket.io v4 emits "connect" again on reconnect;
    // the socket-level "reconnect" event only exists on the Manager.)
    const onReconnect = () => {
      if (publicRoomRefs > 0) socket.emit("kokohor:feed:join-public");
      const uid = userId || lastUserId;
      if (uid) {
        familyRoomRefs.forEach((_n, familyId) =>
          socket.emit("kokohor:feed:join-family", { familyId, userId: uid })
        );
      }
    };
    socket.on("connect", onReconnect);
    return () => {
      socket.off("kokohor:feed:created", onCreated);
      socket.off("kokohor:feed:updated", onUpdated);
      socket.off("kokohor:feed:deleted", onDeleted);
      socket.off("kokohor:feed:comment", onComment);
      socket.off("kokohor:feed:comment-deleted", onCommentDeleted);
      socket.off("kokohor:feed:reaction", onReaction);
      socket.off("kokohor:feed:error", onError);
      socket.off("connect", onReconnect);
    };
  }, [socket, dispatch, userId]);

  // --- Public room join/leave (ref-counted). ---
  useEffect(() => {
    if (!socket || !wantPublic) return;
    publicRoomRefs += 1;
    if (publicRoomRefs === 1) socket.emit("kokohor:feed:join-public");
    return () => {
      publicRoomRefs = Math.max(0, publicRoomRefs - 1);
      if (publicRoomRefs === 0) socket.emit("kokohor:feed:leave-public");
    };
  }, [socket, wantPublic]);

  // --- Family rooms, diffed against what this hook instance holds so a
  // growing/shrinking familyIds list only touches the rooms that changed. ---
  useEffect(() => {
    if (!socket || !userId) return;
    lastUserId = userId;
    const wanted = new Set(familyIdsKey ? familyIdsKey.split(",") : []);
    const joined = joinedFamilyRoomsRef.current;

    wanted.forEach((familyId) => {
      if (!joined.has(familyId)) {
        retainFamily(socket, familyId, userId);
        joined.add(familyId);
      }
    });
    joined.forEach((familyId) => {
      if (!wanted.has(familyId)) {
        releaseFamily(socket, familyId);
        joined.delete(familyId);
      }
    });
  }, [socket, userId, familyIdsKey]);

  // Release every room this instance holds on unmount.
  useEffect(() => {
    return () => {
      if (!socket) return;
      joinedFamilyRoomsRef.current.forEach((familyId) => releaseFamily(socket, familyId));
      joinedFamilyRoomsRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket]);
}
