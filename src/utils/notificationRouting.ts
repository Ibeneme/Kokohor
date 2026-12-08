import type { Href } from "expo-router";

/**
 * Where tapping a notification (in-app list, push, or top banner) goes.
 * Family notifications open the family chat and focus/highlight the item
 * they're about (`focusId` = the feed item, or the legacy source id an
 * activity card points at). Invites / join requests still open the family
 * page, because the user isn't a member yet and can't open its chat.
 */
const NEEDS_FAMILY_PAGE = new Set([
  "FAMILY_INVITE",
  "INVITATION_RECEIVED",
  "FAMILY_JOIN_REQUEST",
  "FAMILY_JOIN_DECLINED",
]);

export interface NotificationLike {
  type?: string;
  familyId?: string;
  relatedId?: string;
  router?: string;
  [key: string]: any;
}

export function hrefForNotification(n: NotificationLike | undefined | null): Href | null {
  if (!n) return null;

  // Post/thread comments. There is no standalone post route in this app —
  // posts open in ContentDetailModal from a feed — so the deep link opens
  // the surface the post lives on and focuses it:
  //   family post  -> family chat, scrolled to that item
  //   public post  -> Home, with the post id to focus
  // `commentId` rides along so the thread can be opened once a dedicated
  // post route exists.
  const postId = n.postId ? String(n.postId) : "";
  const isCommentType =
    n.type === "POST_COMMENT" ||
    n.type === "THREAD_COMMENT" ||
    n.type === "post_comment" ||
    n.type === "thread_comment";

  if (postId && isCommentType) {
    const fam = n.familyId ? String(n.familyId) : "";
    if (fam) {
      return {
        pathname: "/family/chat",
        params: {
          familyId: fam,
          focusId: postId,
          commentId: n.commentId ? String(n.commentId) : "",
        },
      } as Href;
    }
    return {
      pathname: "/(tabs)/home",
      params: {
        focusPostId: postId,
        commentId: n.commentId ? String(n.commentId) : "",
      },
    } as Href;
  }

  // A Safety Net notice is personal: it opens the vault itself (behind the
  // passcode), never the family chat.
  if (n.type === "SAFETY_NET_RELEASED") {
    const vaultId = n.safetyNetId || n.relatedId;
    if (vaultId) {
      return {
        pathname: "/(routers)/family/safety-net-details",
        params: { id: String(vaultId) },
      } as Href;
    }
  }

  const familyId = n.familyId ? String(n.familyId) : "";
  if (familyId && n.type && NEEDS_FAMILY_PAGE.has(n.type)) {
    return { pathname: "/family/[id]", params: { id: familyId } } as Href;
  }
  if (familyId) {
    return {
      pathname: "/family/chat",
      params: { familyId, focusId: n.relatedId ? String(n.relatedId) : "" },
    } as Href;
  }
  if (typeof n.router === "string" && n.router.startsWith("/")) return n.router as Href;
  return null;
}
