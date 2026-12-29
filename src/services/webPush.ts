import { Platform } from "react-native";
import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * Notifications for the browser version (public/sw.js shows them).
 * Phones with the app installed use src/services/pushSetup.ts instead.
 */

const WANTED = "kokohor_web_push"; // set while this browser should receive them
const isWeb = Platform.OS === "web";

export const isIosBrowser = () =>
  isWeb &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    // iPads introduce themselves as Macs.
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

/** True when opened from the home screen (or installed on a computer). */
export const isInstalledWebApp = () =>
  isWeb &&
  (window.matchMedia("(display-mode: standalone)").matches || !!(navigator as any).standalone);

const canPush = () =>
  isWeb && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export type WebPushState =
  | "unavailable" // this browser or the server can't do it
  | "install-first" // iPhone: only works from the home screen
  | "blocked" // refused in the browser's own settings
  | "off"
  | "on";

let publicKey: Promise<string> | null = null;
function getPublicKey() {
  publicKey ??= axiosInstance
    .get("/users/web-push/key")
    .then((res) => {
      if (!res.data?.publicKey) throw new Error("no key");
      return res.data.publicKey as string;
    })
    .catch((err) => {
      publicKey = null;
      throw err;
    });
  return publicKey;
}

export async function getWebPushState(): Promise<WebPushState> {
  if (!isWeb) return "unavailable";
  try {
    await getPublicKey();
  } catch {
    return "unavailable";
  }
  if (!canPush()) return isIosBrowser() && !isInstalledWebApp() ? "install-first" : "unavailable";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(WANTED) ? "on" : "off";
}

async function subscribe() {
  const key = await getPublicKey();
  await navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" });
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  await axiosInstance.post("/users/web-push", { subscription: subscription.toJSON() });
}

/** Call straight from a tap: browsers only show the question then. */
export async function enableWebPush(): Promise<WebPushState> {
  if ((await Notification.requestPermission()) === "granted") {
    await subscribe();
    localStorage.setItem(WANTED, "1");
  }
  return getWebPushState();
}

/** Ties this browser to whoever is signed in now; browsers also renew addresses. */
export async function syncWebPush() {
  if (canPush() && Notification.permission === "granted" && localStorage.getItem(WANTED)) {
    await subscribe();
  }
}

/** Turned off, or signing out: must run while still signed in. */
export async function disableWebPush() {
  if (!canPush() || !localStorage.getItem(WANTED)) return;
  localStorage.removeItem(WANTED);
  const registration = await navigator.serviceWorker.getRegistration("/app/");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  // Unsubscribing here stops them even if the server can't be reached.
  await subscription.unsubscribe();
  await axiosInstance.delete("/users/web-push", { data: { endpoint: subscription.endpoint } });
}

/** Runs `open` with the data of a tapped notification, now or at launch. */
export function onWebNotificationOpened(open: (data: any) => void) {
  if (!isWeb || !("serviceWorker" in navigator) || !("caches" in window)) return () => {};
  const take = async () => {
    const cache = await caches.open("kokohor-opened");
    const saved = await cache.match("/app/opened-notification");
    if (!saved) return;
    await cache.delete("/app/opened-notification");
    const { at, data } = await saved.json();
    if (Date.now() - at < 60_000) open(data);
  };
  const onMessage = (event: MessageEvent) => {
    if (event.data === "notification-opened") take().catch(() => {});
  };
  navigator.serviceWorker.addEventListener("message", onMessage);
  navigator.serviceWorker.startMessages();
  // Let the first screen settle, as with the phone app's launch notification.
  const timer = setTimeout(() => take().catch(() => {}), 1200);
  return () => {
    clearTimeout(timer);
    navigator.serviceWorker.removeEventListener("message", onMessage);
  };
}
