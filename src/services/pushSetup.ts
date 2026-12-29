import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import axiosInstance from "@/src/redux/services/axiosInstance";
import { syncWebPush } from "@/src/services/webPush";

/**
 * Android only displays a push on a notification channel the app has
 * created. The server sends on these ids (utils/notifyUser.js,
 * utils/notificationHelper.js, services/kokohor/pushService.js), so every
 * one of them must exist on the device — a missing channel means the push
 * is silently dropped (this was why chat pushes never showed on Android).
 */
export const ANDROID_CHANNELS = {
  default: "default",
  chat: "chat_messages_v2",
  general: "kokohor_general",
  calls: "incoming_calls",
  callsServer: "kokohor_calls",
} as const;

export async function ensureAndroidChannels() {
  if (Platform.OS !== "android") return;
  const base = {
    sound: "default",
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    enableVibrate: true,
  } as const;
  try {
    await Promise.all([
      Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.default, {
        ...base,
        name: "General",
        importance: Notifications.AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.chat, {
        ...base,
        name: "Messages",
        importance: Notifications.AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.general, {
        ...base,
        name: "Family updates",
        importance: Notifications.AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.calls, {
        name: "Incoming Calls",
        importance: Notifications.AndroidImportance.MAX,
        sound: "ringtone.mp3",
        vibrationPattern: [0, 500, 200, 500, 200, 500],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
        enableVibrate: true,
        enableLights: true,
      }),
      Notifications.setNotificationChannelAsync(ANDROID_CHANNELS.callsServer, {
        name: "Call alerts",
        importance: Notifications.AndroidImportance.MAX,
        sound: "ringtone.mp3",
        vibrationPattern: [0, 500, 200, 500],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
      }),
    ]);
  } catch (err) {
    console.warn("[pushSetup] channel setup failed:", err);
  }
}

function projectId(): string | undefined {
  return (
    (Constants?.expoConfig?.extra as any)?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId ??
    undefined
  );
}

/** Asks for permission (Android 13+ needs POST_NOTIFICATIONS at runtime) and returns the Expo token. */
export async function getPushTokenAsync(): Promise<string | null> {
  if (Platform.OS === "web") return null; // browsers use webPush.ts
  try {
    await ensureAndroidChannels();
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted") {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== "granted") return null;
    const pid = projectId();
    if (!pid) {
      console.warn("[pushSetup] No EAS projectId — push tokens can't be issued.");
      return null;
    }
    const token = await Notifications.getExpoPushTokenAsync({ projectId: pid });
    return token.data || null;
  } catch (err: any) {
    console.warn("[pushSetup] token error:", err?.message || err);
    return null;
  }
}

let lastSentToken: string | null = null;

/**
 * Registers this device's push token with the server. Called on every app
 * start while signed in (not just at login), so a rotated/reinstalled
 * token is always picked up.
 */
export async function registerPushTokenWithServer(force = false) {
  if (Platform.OS === "web") {
    await syncWebPush().catch((err) => console.warn("[pushSetup] web push:", err?.message));
    return null;
  }
  const token = await getPushTokenAsync();
  if (!token) return null;
  if (!force && token === lastSentToken) return token;
  try {
    // The platform tells the server how to deliver incoming calls: Android
    // gets a data push that rings via the app, iOS a visible alert (iOS never
    // wakes a closed app for a silent push).
    await axiosInstance.patch("/users/push-token", {
      expoPushToken: token,
      platform: Platform.OS,
    });
    lastSentToken = token;
  } catch (err) {
    console.warn("[pushSetup] failed to send token to server", err);
  }
  return token;
}
