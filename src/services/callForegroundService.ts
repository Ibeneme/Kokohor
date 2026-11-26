import { Platform } from "react-native";
import notifee, { AndroidImportance, AndroidForegroundServiceType } from "@notifee/react-native";

/**
 * Keeps an active call alive on Android while the app is in the background
 * or the screen is off. Android 11+ revokes microphone access from
 * backgrounded apps unless a foreground service of type "microphone" is
 * running (declared by plugins/withCallForegroundService.js).
 *
 * Safe no-op on iOS (CallKit / background audio mode covers it there).
 */
const CHANNEL_ID = "kokohor_ongoing_call";
const NOTIFICATION_ID = "kokohor-ongoing-call";
let registered = false;
let running = false;

export function registerCallForegroundService() {
  if (Platform.OS !== "android" || registered) return;
  registered = true;
  try {
    // The task must stay pending for as long as the service should run;
    // stopCallForegroundService() ends it.
    notifee.registerForegroundService(
      () =>
        new Promise<void>(() => {
          /* resolved by notifee.stopForegroundService() */
        })
    );
  } catch (e) {
    console.warn("[callFGS] register failed:", e);
  }
}

export async function startCallForegroundService(title = "Kokohor call", body = "Call in progress") {
  if (Platform.OS !== "android" || running) return;
  try {
    registerCallForegroundService();
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: "Ongoing calls",
      importance: AndroidImportance.LOW,
    });
    await notifee.displayNotification({
      id: NOTIFICATION_ID,
      title,
      body,
      android: {
        channelId: CHANNEL_ID,
        asForegroundService: true,
        ongoing: true,
        onlyAlertOnce: true,
        // Microphone type only: it's what keeps the mic open in the
        // background, and (unlike phoneCall) needs no dialer role.
        foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE],
        pressAction: { id: "default", launchActivity: "default" },
      },
    });
    running = true;
  } catch (e) {
    console.warn("[callFGS] start failed:", e);
  }
}

export async function stopCallForegroundService() {
  if (Platform.OS !== "android" || !running) return;
  running = false;
  try {
    await notifee.stopForegroundService();
    await notifee.cancelNotification(NOTIFICATION_ID);
  } catch (e) {
    console.warn("[callFGS] stop failed:", e);
  }
}
