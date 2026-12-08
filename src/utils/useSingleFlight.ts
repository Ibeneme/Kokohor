import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Debounce / single-flight guards for taps.
 *
 * Two different problems, two different tools:
 *
 *  - `useSingleFlight` wraps an ASYNC action so a second tap while the first
 *    is still in flight is dropped. Use it for anything that hits the
 *    network (accept/decline/end a call, submit a form, toggle a setting) —
 *    duplicate requests are how you get two messages sent, two accounts
 *    created, or a toggle that flips back.
 *
 *  - `useTapGuard` wraps a SYNC action with a short cooldown. Use it for
 *    navigation rows and modal triggers, where the damage from a double tap
 *    is two pushed screens or two stacked modals rather than two requests.
 */

const DEFAULT_COOLDOWN_MS = 700;

export interface SingleFlight<A extends any[]> {
  /** Call this from onPress. Extra calls while busy are ignored. */
  run: (...args: A) => void;
  /** True while the wrapped action is running — drive spinners/disabled off this. */
  busy: boolean;
}

export function useSingleFlight<A extends any[]>(
  action: (...args: A) => Promise<unknown> | unknown,
  options: { cooldownMs?: number } = {}
): SingleFlight<A> {
  const { cooldownMs = 0 } = options;
  const [busy, setBusy] = useState(false);
  // A ref, not just state: two taps in the same frame would both read the
  // old `busy` value before React re-rendered.
  const inFlightRef = useRef(false);
  const blockedUntilRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(
    (...args: A) => {
      if (inFlightRef.current) return;
      if (cooldownMs && Date.now() < blockedUntilRef.current) return;

      inFlightRef.current = true;
      setBusy(true);

      Promise.resolve()
        .then(() => action(...args))
        .catch((err) => {
          // Swallowing here would hide real failures; the caller's own
          // try/catch still runs first, so this is only a last resort.
          console.warn("[useSingleFlight] action threw:", err);
        })
        .finally(() => {
          inFlightRef.current = false;
          if (cooldownMs) blockedUntilRef.current = Date.now() + cooldownMs;
          // Don't touch state after unmount (common when the action
          // navigates away, e.g. ending a call).
          if (mountedRef.current) setBusy(false);
        });
    },
    [action, cooldownMs]
  );

  return { run, busy };
}

/**
 * Short cooldown for synchronous handlers — navigation pushes, opening a
 * modal, expanding a row. Returns a wrapped handler, nothing else needed.
 */
export function useTapGuard<A extends any[]>(
  handler: (...args: A) => void,
  cooldownMs: number = DEFAULT_COOLDOWN_MS
): (...args: A) => void {
  const blockedUntilRef = useRef(0);

  return useCallback(
    (...args: A) => {
      const now = Date.now();
      if (now < blockedUntilRef.current) return;
      blockedUntilRef.current = now + cooldownMs;
      handler(...args);
    },
    [handler, cooldownMs]
  );
}

/**
 * Module-level guard for actions fired outside React (socket handlers,
 * notification callbacks) or shared across components — e.g. making sure
 * "accept call" can only run once per call key no matter which surface
 * triggered it.
 */
const firedKeys = new Map<string, number>();

export function runOnce(key: string, action: () => void, windowMs = 3000): boolean {
  const now = Date.now();
  const last = firedKeys.get(key) || 0;
  if (now - last < windowMs) return false;
  firedKeys.set(key, now);
  // Keep the map from growing without bound across a long session.
  if (firedKeys.size > 200) {
    for (const [k, t] of firedKeys) {
      if (now - t > windowMs) firedKeys.delete(k);
    }
  }
  action();
  return true;
}
