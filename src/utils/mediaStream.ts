import type { MediaStream } from "@livekit/react-native-webrtc";

/**
 * True when `stream` has at least one usable track of `kind`. <RTCView>
 * must only be mounted for such a stream: rendering a stream whose video
 * track ended (camera stopped, peer turned video off, call torn down) or
 * that has no video track yet shows a black / frozen frame and can log
 * native "stream not found" errors on Android.
 */
export function hasLiveTrack(
  stream: MediaStream | null | undefined,
  kind: "video" | "audio" = "video"
): boolean {
  if (!stream) return false;
  try {
    const tracks = kind === "video" ? stream.getVideoTracks() : stream.getAudioTracks();
    return tracks.some((t: any) => t && t.readyState !== "ended" && t.enabled !== false);
  } catch {
    return false;
  }
}

/** The stream's URL for <RTCView>, or null when it can't be rendered. */
export function renderableStreamURL(
  stream: MediaStream | null | undefined
): string | null {
  if (!hasLiveTrack(stream, "video")) return null;
  try {
    const url = (stream as any).toURL?.();
    return typeof url === "string" && url.length > 0 ? url : null;
  } catch {
    return null;
  }
}
