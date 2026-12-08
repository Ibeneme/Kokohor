import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Saved-account registry for multi-account switching (max 5).
 *
 * Storage is deliberately split:
 *  - Each account's session TOKEN lives in its own SecureStore key
 *    (keychain / keystore). One key per account rather than one blob,
 *    because SecureStore warns above ~2048 bytes per item on iOS and five
 *    JWTs in a single value would risk crossing that.
 *  - The non-secret display metadata (name, email, picture, avatar) lives in
 *    AsyncStorage, so rendering the switcher never needs to touch the
 *    keychain or decrypt five items.
 *
 * The *active* account's token is still written to the existing
 * `co_authTokens` key by secureStore.saveAuthToken, so axiosInstance and the
 * socket keep reading the current token with no changes on their side.
 */

export const MAX_ACCOUNTS = 5;

const ACCOUNTS_KEY = "co_savedAccounts";
const ACTIVE_ID_KEY = "co_activeAccountId";
const TOKEN_PREFIX = "co_acct_token_";

export interface SavedAccount {
  userId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  profilePicture?: string | null;
  avatarConfig?: Record<string, any> | null;
  verificationStatus?: string;
  verificationBadgeVisible?: boolean;
  /** Epoch ms — used to order the switcher most-recently-used first. */
  lastUsedAt: number;
}

/** SecureStore keys allow [A-Za-z0-9._-] only; Mongo ids are hex so this is safe. */
const tokenKeyFor = (userId: string) =>
  `${TOKEN_PREFIX}${String(userId).replace(/[^A-Za-z0-9._-]/g, "")}`;

const secureGet = async (key: string): Promise<string | null> => {
  if (Platform.OS === "web") return localStorage.getItem(key);
  return SecureStore.getItemAsync(key);
};
const secureSet = async (key: string, value: string): Promise<void> => {
  if (Platform.OS === "web") {
    localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
};
const secureDelete = async (key: string): Promise<void> => {
  if (Platform.OS === "web") {
    localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
};

export async function listAccounts(): Promise<SavedAccount[]> {
  try {
    const raw = await AsyncStorage.getItem(ACCOUNTS_KEY);
    const list: SavedAccount[] = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  } catch {
    return [];
  }
}

async function writeAccounts(list: SavedAccount[]): Promise<void> {
  await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
}

export async function getActiveAccountId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export async function setActiveAccountId(userId: string | null): Promise<void> {
  try {
    if (!userId) await AsyncStorage.removeItem(ACTIVE_ID_KEY);
    else await AsyncStorage.setItem(ACTIVE_ID_KEY, userId);
  } catch {
    /* non-fatal */
  }
}

export async function getAccountToken(userId: string): Promise<string | null> {
  return secureGet(tokenKeyFor(userId));
}

export interface SaveAccountResult {
  ok: boolean;
  /** Set when the 5-account cap blocks a genuinely new account. */
  reason?: "limit";
  accounts: SavedAccount[];
}

/**
 * Adds or refreshes an account. Re-saving an account that's already in the
 * list is always allowed (it just refreshes the token/metadata) — the cap
 * only blocks adding a *new* sixth account.
 */
export async function saveAccount(
  account: Omit<SavedAccount, "lastUsedAt">,
  token: string
): Promise<SaveAccountResult> {
  const list = await listAccounts();
  const existingIndex = list.findIndex((a) => a.userId === account.userId);

  if (existingIndex === -1 && list.length >= MAX_ACCOUNTS) {
    return { ok: false, reason: "limit", accounts: list };
  }

  const entry: SavedAccount = { ...account, lastUsedAt: Date.now() };
  if (existingIndex >= 0) list[existingIndex] = entry;
  else list.push(entry);

  await secureSet(tokenKeyFor(account.userId), token);
  await writeAccounts(list);
  return { ok: true, accounts: list.sort((a, b) => b.lastUsedAt - a.lastUsedAt) };
}

/** Bumps an account to the top of the switcher without touching its token. */
export async function touchAccount(userId: string): Promise<void> {
  const list = await listAccounts();
  const index = list.findIndex((a) => a.userId === userId);
  if (index === -1) return;
  list[index].lastUsedAt = Date.now();
  await writeAccounts(list);
}

export async function removeAccount(userId: string): Promise<SavedAccount[]> {
  const list = await listAccounts();
  const next = list.filter((a) => a.userId !== userId);
  await writeAccounts(next);
  await secureDelete(tokenKeyFor(userId));
  const active = await getActiveAccountId();
  if (active === userId) await setActiveAccountId(null);
  return next;
}

/** Full wipe — used on "sign out of all accounts". */
export async function clearAllAccounts(): Promise<void> {
  const list = await listAccounts();
  await Promise.all(list.map((a) => secureDelete(tokenKeyFor(a.userId))));
  await AsyncStorage.multiRemove([ACCOUNTS_KEY, ACTIVE_ID_KEY]);
}

export function accountDisplayName(a: SavedAccount): string {
  const name = [a.firstName, a.lastName].filter(Boolean).join(" ").trim();
  return name || a.email || "Account";
}
