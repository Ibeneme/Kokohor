import { useEffect, useState } from "react";

/**
 * Whether the chat lock has been unlocked for the current app session.
 * Deliberately in-memory only (not AsyncStorage) — it resets to locked
 * every time the app cold-starts, which is the whole point of a lock.
 */
let unlocked = false;
const listeners = new Set<() => void>();

export function isChatUnlockedThisSession() {
  return unlocked;
}

export function setChatUnlockedThisSession(next: boolean) {
  unlocked = next;
  listeners.forEach((fn) => fn());
}

/** Re-renders the calling component whenever the unlocked flag changes. */
export function useChatUnlocked(): boolean {
  const [value, setValue] = useState(unlocked);
  useEffect(() => {
    const listener = () => setValue(unlocked);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return value;
}
