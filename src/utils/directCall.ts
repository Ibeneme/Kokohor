import type { useRouter } from "expo-router";

type AppRouter = ReturnType<typeof useRouter>;

export type DirectCallType = "audio" | "video";

export interface DirectCallTarget {
  /** Call room id. Use the chat's uuid when calling from a chat. */
  roomId: string;
  callerId: string;
  receiverId: string;
  receiverName?: string;
  receiverProfilePicture?: string | null;
}

/**
 * Opens the call screen as the caller. `type: "video"` starts the call with
 * the camera on (CallProvider.connectCall asks for camera permission, adds
 * the video track and tells the other side it's a video call).
 */
export function startDirectCall(router: AppRouter, target: DirectCallTarget, type: DirectCallType) {
  router.push({
    pathname: "/call/audio-call" as any,
    params: {
      roomId: target.roomId,
      callerId: target.callerId,
      receiverId: target.receiverId,
      receiverName: target.receiverName || "",
      receiverProfilePicture: target.receiverProfilePicture || "",
      isCaller: "true",
      callType: type,
      ...(type === "video" ? { initialMode: "video" } : {}),
    },
  });
}

/** The same room id the 1-1 chat uses for two people. */
export const directChatRoomId = (a: string, b: string) => [a, b].sort().join("_");

/**
 * Call this instead of `startDirectCall` directly from any "call" button.
 * Calling is no longer gated behind a request/approval step — anyone can
 * call anyone directly — so this just opens the call screen. Kept as a
 * named export (rather than inlined at every call site) so nothing else
 * needs to change if calling behavior ever needs a hook here again.
 */
export async function requestAwareCall(
  router: AppRouter,
  target: DirectCallTarget,
  type: DirectCallType
) {
  startDirectCall(router, target, type);
}
