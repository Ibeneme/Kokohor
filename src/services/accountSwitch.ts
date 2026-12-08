import { store, resetAllState } from "@/src/redux/store";
import { hydrateStore } from "@/src/redux/offlinePersist";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { saveAuthToken, getAuthToken } from "@/src/redux/services/secureStore";
import { registerPushTokenWithServer } from "@/src/services/pushSetup";
import {
  SavedAccount,
  getAccountToken,
  listAccounts,
  saveAccount,
  setActiveAccountId,
  touchAccount,
} from "@/src/services/accountStore";

/**
 * Account switching.
 *
 * The ordering here is the whole feature, so it's worth stating:
 *
 *  1. Write the target account's token to the ACTIVE token key first.
 *     axiosInstance and the socket's `auth` callback both read that key, so
 *     every request made from this point on is already authenticated as the
 *     new account. Doing this after the state reset would let the profile
 *     refetch go out as the *previous* user.
 *  2. Reset the whole Redux tree. Clearing `user` is also what makes
 *     SocketProvider (keyed on user._id) tear down the old socket, which is
 *     how the previous account stops receiving its chat/call events.
 *  3. Refetch the profile with the new token. Setting `user` again brings up
 *     a fresh socket that registers the NEW user's room — and because the
 *     auth callback re-reads the token, it authenticates as the new account.
 *  4. Re-point this device's push token at the new account, so notifications
 *     stop arriving for the account that's no longer in the foreground.
 */

export interface SwitchResult {
  ok: boolean;
  message?: string;
}

/** Captures (or refreshes) the signed-in account in the saved-account list. */
export async function captureCurrentAccount(
  user: any,
  token: string
): Promise<{ ok: boolean; reason?: "limit" }> {
  const userId = String(user?._id || user?.id || "");
  if (!userId || !token) return { ok: true };

  const result = await saveAccount(
    {
      userId,
      email: user.email || "",
      firstName: user.firstName,
      lastName: user.lastName,
      profilePicture: user.profilePicture ?? null,
      avatarConfig: user.avatarConfig ?? null,
      verificationStatus: user.verificationStatus,
      verificationBadgeVisible: user.verificationBadgeVisible,
    },
    token
  );

  if (result.ok) await setActiveAccountId(userId);
  return { ok: result.ok, reason: result.reason };
}

export async function switchToAccount(account: SavedAccount): Promise<SwitchResult> {
  const token = await getAccountToken(account.userId);
  if (!token) {
    return {
      ok: false,
      message:
        "That account's session has expired on this device. Sign in again to re-add it.",
    };
  }

  // 1 — make the new token the active one before any request goes out.
  await saveAuthToken(token);

  // saveAuthToken refuses to store an expired JWT, so re-read it to confirm
  // the session is actually usable rather than failing later mid-screen.
  const active = await getAuthToken();
  if (!active) {
    return {
      ok: false,
      message:
        "That account's session has expired. Sign in again to re-add it.",
    };
  }

  await setActiveAccountId(account.userId);
  await touchAccount(account.userId);

  // 2 — drop every trace of the previous account's data (and its socket).
  store.dispatch(resetAllState());

  // 2b — bring in the NEW account's cached data, if any.
  //
  // setActiveAccountId above has already moved the active account, so the
  // cache reads here are scoped to the incoming user. The outgoing
  // account's cache is left on disk untouched — switching back should be
  // instant, and its keys are namespaced by user id so it is unreachable
  // from this session. Sign-out is what clears it.
  try {
    await hydrateStore(store.dispatch, account.userId);
  } catch {
    // A missing or unreadable cache just means starting from the network.
  }

  // 3 — repopulate as the new account; this also brings the socket back up.
  try {
    await (store.dispatch as any)(fetchUserProfile()).unwrap();
  } catch {
    return {
      ok: false,
      message: "Couldn't load that account. Check your connection and try again.",
    };
  }

  // 4 — bind this device's push token to the account now in use.
  registerPushTokenWithServer(true).catch(() => {
    /* notifications are best-effort; the switch itself already succeeded */
  });

  return { ok: true };
}

/** True when another account is already saved and ready to switch into. */
export async function hasOtherAccounts(currentUserId?: string): Promise<boolean> {
  const list = await listAccounts();
  return list.some((a) => a.userId !== currentUserId);
}
