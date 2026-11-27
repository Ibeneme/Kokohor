import { PermissionsAndroid, Platform } from "react-native";
import notifee, { AndroidImportance, AndroidForegroundServiceType } from "@notifee/react-native";

/**
 * Keeps an active call alive on Android while the app is in the background
 * or the screen is off. Android 11+ revokes microphone (and camera) access
 * from backgrounded apps unless a foreground service of the matching type is
 * running; Android 14+ additionally requires every type to be declared in the
 * manifest (plugins/withCallForegroundService.js declares microphone|camera)
 * AND its runtime permission to be granted before the service starts, or
 * startForeground() throws.
 *
 * Starts/stops are serialized through one promise chain, so a quick
 * start → stop (call declined right away) can never leave a stray service
 * running, and a start that fails never crashes the call.
 *
 * Safe no-op on iOS (background audio mode / CallKit covers it there).
 */
const CHANNEL_ID = "kokohor_ongoing_call";
const NOTIFICATION_ID = "kokohor-ongoing-call";
let registered = false;
let running = false;
let wantVideo = false;
let chain: Promise<void> = Promise.resolve();

const enqueue = (fn: () => Promise<void>) => {
  chain = chain.then(fn).catch((e) => console.warn("[callFGS]", e));
  return chain;
};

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

async function granted(permission: string) {
  try {
    return await PermissionsAndroid.check(permission as any);
  } catch {
    return false;
  }
}

async function serviceTypes(video: boolean) {
  const types: number[] = [];
  if (await granted(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)) {
    types.push(AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE);
  }
  if (video && (await granted(PermissionsAndroid.PERMISSIONS.CAMERA))) {
    types.push(AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_CAMERA);
  }
  return types;
}

async function display(title: string, body: string, types: number[]) {
  await notifee.displayNotification({
    id: NOTIFICATION_ID,
    title,
    body,
    android: {
      channelId: CHANNEL_ID,
      asForegroundService: true,
      ongoing: true,
      onlyAlertOnce: true,
      foregroundServiceTypes: types as any,
      pressAction: { id: "default", launchActivity: "default" },
    },
  });
}

/**
 * Start (or, when already running, update) the call service. Call it only
 * after the microphone permission was granted — see callPermissions.ts.
 */
export function startCallForegroundService(
  title = "Kokohor call",
  body = "Call in progress",
  opts: { video?: boolean } = {}
) {
  if (Platform.OS !== "android") return Promise.resolve();
  const video = !!opts.video;
  return enqueue(async () => {
    if (running && video === wantVideo) return;
    registerCallForegroundService();
    const types = await serviceTypes(video);
    if (!types.length) {
      console.warn("[callFGS] no granted permission for a call service type — not started");
      return;
    }
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: "Ongoing calls",
      importance: AndroidImportance.LOW,
    });
    try {
      await display(title, body, types);
    } catch (e) {
      // e.g. camera type refused by the OS — fall back to microphone only.
      if (types.length > 1) await display(title, body, [types[0]]);
      else throw e;
    }
    running = true;
    wantVideo = video;
  });
}

export function stopCallForegroundService() {
  if (Platform.OS !== "android") return Promise.resolve();
  return enqueue(async () => {
    if (!running) return;
    running = false;
    wantVideo = false;
    try {
      await notifee.stopForegroundService();
    } finally {
      await notifee.cancelNotification(NOTIFICATION_ID).catch(() => {});
    }
  });
}
