import Constants from "expo-constants";

interface AppExtra {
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

// The server address comes from the EAS environment variable
// EXPO_PUBLIC_API_BASE_URL (expo.dev → project → Environment variables), or a
// local .env file. It is baked in when a build or update is made, so a change
// reaches users with the next `npm run update:prod` or store build.
// "https://host" and "https://host/api/v1" both work; a missing or malformed
// value falls back to DEFAULT_HOST so a typo can't leave the app without a server.
const DEFAULT_HOST = 'https://kindred-server.onrender.com'

const envUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || "").trim();
const serverHost = /^https?:\/\/[^\s/]+/.test(envUrl)
  ? envUrl.replace(/\/+$/, "").replace(/\/api\/v1$/, "")
  : DEFAULT_HOST;

export const config: AppConfig = {
  apiBaseUrl: `${serverHost}/api/v1`,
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
