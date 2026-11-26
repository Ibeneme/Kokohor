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
