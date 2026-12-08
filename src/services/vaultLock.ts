/**
 * ONE lock for the two private areas: Safety Net and Personal Notes.
 *
 * They are separate features, but they are protected by the same passcode
 * and unlocked together — enter it for one and the other opens too, so the
 * user is not asked twice while moving between them.
 *
 * The unlock lives in memory only. It ends when the app goes to the
 * background, after 10 minutes without use, or on sign-out (process state
 * is dropped), so a phone left on the table is locked again.
 */
import { AppState } from "react-native";

const IDLE_MS = 10 * 60 * 1000;
let unlockedAt = 0;

export function isVaultUnlocked(): boolean {
  if (!unlockedAt) return false;
  if (Date.now() - unlockedAt > IDLE_MS) {
    unlockedAt = 0;
    return false;
  }
  return true;
}

/** Call after a correct passcode, and while the user keeps using the area. */
export function markVaultUnlocked() {
  unlockedAt = Date.now();
}

export function lockVault() {
  unlockedAt = 0;
}

AppState.addEventListener("change", (state) => {
  if (state === "background") lockVault();
});
