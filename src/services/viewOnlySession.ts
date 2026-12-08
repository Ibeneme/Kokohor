import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { store, resetAllState } from "@/src/redux/store";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { saveAuthToken } from "@/src/redux/services/secureStore";
import { getAccountToken } from "@/src/services/accountStore";

/**
 * Parent "view-only" sessions.
 *
 * Entering swaps the active token for a short-lived, server-issued view-only
 * token for the CHILD account. Every write made with that token is refused
 * server-side (middlewares/kokohor/viewOnly.js), so this is a real lock, not
 * a UI pretence.
 *
 * Deliberately NOT done here: re-registering the device push token. The
 * device belongs to the parent, and pointing it at the child's account would
 * hijack the child's own notification delivery. A view-only session is for
 * looking, so it leaves push routing alone.
 */

const SESSION_KEY = "co_viewOnlySession";

export interface ViewOnlyInfo {
  parentUserId: string;
  childId: string;
  childName: string;
}

const listeners = new Set<() => void>();
let cached: ViewOnlyInfo | null = null;
let loaded = false;

function notify() {
  listeners.forEach((fn) => fn());
}

async function readSession(): Promise<ViewOnlyInfo | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as ViewOnlyInfo) : null;
  } catch {
    return null;
  }
}

export async function getViewOnlySession(): Promise<ViewOnlyInfo | null> {
  cached = await readSession();
  loaded = true;
  return cached;
}

export async function enterViewOnlySession(
  childToken: string,
  child: { _id: string; firstName?: string; lastName?: string; email?: string }
): Promise<boolean> {
  const parentUserId = String(store.getState().user.user?._id || "");
  if (!parentUserId) return false;

  // The parent's own token must already be saved, or there'd be no way back.
  const parentToken = await getAccountToken(parentUserId);
  if (!parentToken) return false;

  const info: ViewOnlyInfo = {
    parentUserId,
    childId: String(child._id),
    childName:
      [child.firstName, child.lastName].filter(Boolean).join(" ") ||
      child.email ||
      "this account",
  };

  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(info));
  cached = info;
  loaded = true;
  notify();

  await saveAuthToken(childToken);
  store.dispatch(resetAllState());
  try {
    await (store.dispatch as any)(fetchUserProfile()).unwrap();
  } catch {
    // Roll back rather than stranding the parent in a half-switched state.
    await exitViewOnlySession();
    return false;
  }
  return true;
}

/** Restores the parent's own session. Safe to call even if none is active. */
export async function exitViewOnlySession(): Promise<boolean> {
  const info = cached || (await readSession());
  await AsyncStorage.removeItem(SESSION_KEY);
  cached = null;
  loaded = true;
  notify();

  if (!info) return false;

  const parentToken = await getAccountToken(info.parentUserId);
  if (!parentToken) return false;

  await saveAuthToken(parentToken);
  store.dispatch(resetAllState());
  try {
    await (store.dispatch as any)(fetchUserProfile()).unwrap();
  } catch {
    return false;
  }
  return true;
}

/** Re-renders the caller whenever a view-only session starts or ends. */
export function useViewOnly(): ViewOnlyInfo | null {
  const [info, setInfo] = useState<ViewOnlyInfo | null>(cached);

  useEffect(() => {
    const listener = () => setInfo(cached);
    listeners.add(listener);
    if (!loaded) {
      getViewOnlySession().then(() => setInfo(cached));
    }
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return info;
}
