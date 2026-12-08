/**
 * Referrals — client side.
 *
 *  - A code arrives from a link (/r/<code>), from the first launch after an
 *    install (the server matches the earlier website click), or by typing.
 *  - It is kept on the device until someone is signed in, then claimed.
 *  - The server decides everything that matters (own code, same device,
 *    already referred, too late) and its message is shown as-is.
 */
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import axiosInstance from "@/src/redux/services/axiosInstance";
import { SHARE_BASE_URL } from "@/src/redux/services/config";

const PENDING_KEY = "kokohor:pendingReferral";
const FIRST_LAUNCH_KEY = "kokohor:referralFirstLaunchDone";
const DEVICE_KEY = "kokohor:deviceId";

export type ReferralSource = "link" | "code" | "deferred" | "signup";

export interface PendingReferral {
  code: string;
  source: ReferralSource;
  at: number;
}

export interface ReferralHistoryItem {
  _id: string;
  status: "signed_up" | "qualified";
  source: ReferralSource;
  joinedAt: string;
  qualifiedAt?: string | null;
  user: { _id: string; name: string; profilePicture?: string };
}

export interface ReferralSummary {
  code: string;
  link: string;
  stats: {
    clicks: number;
    opens: number;
    installs: number;
    signedUp: number;
    qualified: number;
    pending: number;
  };
  referredBy: { name: string; at?: string } | null;
  canEnterCode: boolean;
  claimWindowDays: number;
  history: ReferralHistoryItem[];
}

export const normalizeReferralCode = (raw: string) =>
  String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);

export const referralLinkFor = (code: string) => `${SHARE_BASE_URL}/r/${code}`;

let deviceIdPromise: Promise<string> | null = null;
/** Stable per-install id; lets the server spot one phone, many accounts. */
export function getDeviceId(): Promise<string> {
  if (!deviceIdPromise) {
    deviceIdPromise = (async () => {
      try {
        const native =
          Platform.OS === "android"
            ? Application.getAndroidId()
            : await Application.getIosIdForVendorAsync();
        if (native) return `${Platform.OS}:${native}`;
      } catch {}
      try {
        const saved = await AsyncStorage.getItem(DEVICE_KEY);
        if (saved) return saved;
        const made = `${Platform.OS}:gen-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 12)}`;
        await AsyncStorage.setItem(DEVICE_KEY, made);
        return made;
      } catch {
        return `${Platform.OS}:unknown`;
      }
    })();
  }
  return deviceIdPromise;
}

async function deviceHeaders() {
  return { "x-device-id": await getDeviceId() };
}

export async function getPendingReferral(): Promise<PendingReferral | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingReferral;
    // An invite older than 30 days is past the claim window anyway.
    if (!p?.code || Date.now() - p.at > 30 * 24 * 60 * 60 * 1000) {
      await AsyncStorage.removeItem(PENDING_KEY);
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

export async function clearPendingReferral() {
  try {
    await AsyncStorage.removeItem(PENDING_KEY);
  } catch {}
}

/**
 * Remembers a code until it can be claimed. The first code wins: a second
 * link tapped later does not replace the invite that brought the user in.
 */
export async function rememberReferralCode(
  rawCode: string,
  source: ReferralSource
): Promise<PendingReferral | null> {
  const code = normalizeReferralCode(rawCode);
  if (code.length < 4) return null;
  const existing = await getPendingReferral();
  if (existing) return existing;
  const pending: PendingReferral = { code, source, at: Date.now() };
  try {
    await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {}
  // Funnel tracking: the link opened the app. Never blocks anything.
  if (source === "link") {
    axiosInstance
      .post(
        "/referrals/event",
        { code, type: "open", platform: Platform.OS },
        { headers: await deviceHeaders() }
      )
      .catch(() => {});
  }
  return pending;
}

/**
 * Install attribution. Once per install: asks the server whether this
 * network recently clicked exactly one referral link, and if so keeps that
 * code as if the link had opened the app.
 */
export async function resolveDeferredReferral(): Promise<void> {
  try {
    if (await AsyncStorage.getItem(FIRST_LAUNCH_KEY)) return;
    await AsyncStorage.setItem(FIRST_LAUNCH_KEY, String(Date.now()));
    if (await getPendingReferral()) return;
    const res = await axiosInstance.post(
      "/referrals/resolve",
      { platform: Platform.OS },
      { headers: await deviceHeaders(), timeout: 8000 }
    );
    const code = normalizeReferralCode(res.data?.code || "");
    if (code) await rememberReferralCode(code, "deferred");
  } catch {
    // Offline on first launch: typing the code still works.
  }
}

export interface ClaimResult {
  ok: boolean;
  /** Server reason code when it was refused (SELF_REFERRAL, …). */
  code?: string;
  message: string;
  /** True when retrying later could succeed (offline / server down). */
  retry?: boolean;
}

export async function claimReferral(
  rawCode: string,
  source: ReferralSource
): Promise<ClaimResult> {
  const code = normalizeReferralCode(rawCode);
  if (code.length < 4) {
    return { ok: false, code: "INVALID_CODE", message: "Enter a valid referral code." };
  }
  try {
    const res = await axiosInstance.post(
      "/referrals/claim",
      { code, source, platform: Platform.OS, deviceId: await getDeviceId() },
      { headers: await deviceHeaders() }
    );
    return { ok: true, message: res.data?.message || "Referral applied." };
  } catch (e: any) {
    // The shared axios instance rejects with { status, message, data, offline }.
    const status = e?.status ?? e?.response?.status;
    const data = e?.data ?? e?.response?.data;
    if (!status || status >= 500 || e?.offline) {
      return {
        ok: false,
        retry: true,
        message: "Couldn't reach Kokohor. Your code is saved and will be applied when you're back online.",
      };
    }
    return {
      ok: false,
      code: data?.code,
      message: data?.message || e?.message || "This referral code could not be applied.",
    };
  }
}

/**
 * Claims the remembered code for whoever just signed in. A definite refusal
 * clears it (it will never succeed); a network failure keeps it for later.
 */
export async function claimPendingReferral(): Promise<ClaimResult | null> {
  const pending = await getPendingReferral();
  if (!pending) return null;
  const result = await claimReferral(pending.code, pending.source);
  if (result.ok || !result.retry) await clearPendingReferral();
  return result;
}

export async function fetchReferralSummary(): Promise<ReferralSummary> {
  const res = await axiosInstance.get("/referrals/me", {
    headers: await deviceHeaders(),
  });
  return res.data as ReferralSummary;
}
