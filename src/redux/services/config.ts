import Constants from "expo-constants";

interface AppExtra {
  apiBaseUrl?: string;
  shareBaseUrl?: string;
  socketUrl?: string;
  googleClientId?: string;
  googleIosId?: string;
  googleAndroidId?: string;
}

type AppConfig = {
  apiBaseUrl: string;
  googleClientId?: string;
  googleIosId?: string;
  googleAndroidId?: string;
};

const extra = (Constants.expoConfig?.extra || {}) as AppExtra;

// app.json's `extra` block currently defines neither `apiBaseUrl` nor
// `socketUrl` (only `router` and `eas.projectId`), so both fall back to this
// default. This project's own git history (the single "initial commit") has
// this exact host as both BASE_SOCKET and the apiBaseUrl fallback — the
// working tree had it swapped to 'http://localhost:5005' uncommitted, which
// would have silently broken every real device/build pointed at this code.
// Set EXPO_PUBLIC_API_BASE_URL / app.json's extra.apiBaseUrl (and optionally
// extra.socketUrl) for local development against a different host.
// The live server: reachable from any Android phone or emulator, and the
// one every installed APK uses, so calls between devices meet on the same
// server. `localhost` only works on this Mac (an emulator needs
// `adb reverse tcp:5005 tcp:5005`, a real phone cannot reach it at all).
// For local server testing set EXPO_PUBLIC_API_BASE_URL instead of editing
// this line.
const DEFAULT_HOST = 'https://kindred-server.onrender.com'

export const config: AppConfig = {
  apiBaseUrl: extra.apiBaseUrl || process.env.EXPO_PUBLIC_API_BASE_URL || `${DEFAULT_HOST}/api/v1`,
  googleClientId: extra.googleClientId,
  googleIosId: extra.googleIosId,
  googleAndroidId: extra.googleAndroidId,
};

// The socket server is the same host as the REST API, minus the `/api/v1`
// (or any other trailing path) suffix — it was previously hardcoded to
// 'http://localhost:5005', which silently broke socket connectivity on any
// real device or non-local deployment. Prefer an explicit socketUrl/env
// override when one is configured; otherwise derive it from apiBaseUrl so
// the two never drift apart.
function deriveSocketUrl(apiBaseUrl: string): string {
  try {
    const { protocol, host } = new URL(apiBaseUrl);
    return `${protocol}//${host}`;
  } catch {
    return DEFAULT_HOST;
  }
}

export const BASE_SOCKET =
  extra.socketUrl || process.env.EXPO_PUBLIC_SOCKET_URL || deriveSocketUrl(config.apiBaseUrl);


/**
 * Public landing domain for share links (https://kokohorcircle.com/post/<id>).
 * Must match the associated domain / intent filter host in app.json.
 */
export const SHARE_BASE_URL = (
  extra.shareBaseUrl ||
  process.env.EXPO_PUBLIC_SHARE_BASE_URL ||
  // www, not the apex: kokohorcircle.com 301-redirects to www, and a
  // redirecting host can never be verified for Universal / App Links.
  "https://www.kokohorcircle.com"
).replace(/\/$/, "");

export const postShareUrl = (id: string) => `${SHARE_BASE_URL}/post/${id}`;
