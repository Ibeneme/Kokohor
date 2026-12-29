import { Linking, PermissionsAndroid, Platform } from "react-native";
import { mediaDevices } from "@livekit/react-native-webrtc";
import { appAlert } from "@/src/ui/Dialog";

/**
 * Runtime permissions for calls (Android). Shared by 1-1 (CallProvider) and
 * group calls (GroupCallProvider).
 *
 *  - RECORD_AUDIO is required. It must be granted BEFORE the microphone
 *    foreground service starts — on Android 14+ starting a "microphone"
 *    foreground service without it throws a SecurityException.
 *  - CAMERA only for video. Also gates the "camera" foreground-service type.
 *  - BLUETOOTH_CONNECT (Android 12+) is optional: it lets InCallManager route
 *    audio to a Bluetooth headset. Denying it never blocks the call.
 *
 * Every call is wrapped so a permission API failure resolves to "denied"
 * instead of crashing the call flow.
 */
// PermissionsAndroid does not exist in browsers.
const P = (PermissionsAndroid?.PERMISSIONS ?? {}) as any;
const R = PermissionsAndroid?.RESULTS;

const apiLevel = () => (Platform.OS === "android" ? Number(Platform.Version) || 0 : 0);

export async function hasAndroidPermission(permission: string): Promise<boolean> {
  if (Platform.OS !== "android" || !permission) return true;
  try {
    return await PermissionsAndroid.check(permission as any);
  } catch {
    return false;
  }
}

export interface CallPermissionResult {
  mic: boolean;
  camera: boolean;
  bluetooth: boolean;
  /** true when the user chose "Don't ask again" for a required permission. */
  blocked: boolean;
}

/** Browsers only ask when a device is opened, so open it and let go again. */
async function webCanOpen(video: boolean): Promise<boolean> {
  try {
    const stream = await mediaDevices.getUserMedia({ audio: true, video });
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch (e) {
    console.warn("[callPermissions] browser refused:", e);
    return false;
  }
}

export async function ensureCallPermissions(opts: { video?: boolean } = {}): Promise<CallPermissionResult> {
  if (Platform.OS === "web") {
    // One prompt for both; a missing or refused camera still allows a voice call.
    const camera = !!opts.video && (await webCanOpen(true));
    const mic = camera || (await webCanOpen(false));
    return { mic, camera, bluetooth: true, blocked: false };
  }
  if (Platform.OS !== "android") {
    return { mic: true, camera: true, bluetooth: true, blocked: false };
  }
  const wanted: string[] = [P.RECORD_AUDIO];
  if (opts.video) wanted.push(P.CAMERA);
  if (apiLevel() >= 31 && P.BLUETOOTH_CONNECT) wanted.push(P.BLUETOOTH_CONNECT);

  try {
    const res: Record<string, string> = (await PermissionsAndroid.requestMultiple(wanted as any)) as any;
    const ok = (p: string) => res[p] === R.GRANTED;
    const mic = ok(P.RECORD_AUDIO);
    return {
      mic,
      camera: opts.video ? ok(P.CAMERA) : await hasAndroidPermission(P.CAMERA),
      bluetooth: apiLevel() >= 31 ? ok(P.BLUETOOTH_CONNECT) : true,
      blocked: res[P.RECORD_AUDIO] === R.NEVER_ASK_AGAIN,
    };
  } catch (e) {
    console.warn("[callPermissions] request failed:", e);
    return { mic: false, camera: false, bluetooth: false, blocked: false };
  }
}

export async function ensureCameraPermission(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  try {
    const res = await PermissionsAndroid.request(P.CAMERA);
    return res === R.GRANTED;
  } catch {
    return false;
  }
}

/** Explains a missing microphone permission and offers the settings page. */
export function alertMicPermission(blocked: boolean) {
  appAlert(
    "Microphone needed",
    blocked
      ? "Microphone access is turned off for Kokohor. Turn it on in Settings to make and answer calls."
      : Platform.OS === "web"
        ? "Allow the microphone for this site in your browser (the icon beside the address), check that one is connected, then try again."
        : "Kokohor needs microphone access to make and answer calls.",
    blocked
      ? [
          { text: "Not now", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings().catch(() => {}) },
        ]
      : [{ text: "OK" }]
  );
}
