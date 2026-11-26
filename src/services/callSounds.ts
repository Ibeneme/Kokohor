import { DeviceEventEmitter, Platform, Vibration } from "react-native";
import InCallManager from "react-native-incall-manager";

/**
 * Call ringer sounds, shared by 1-1 (CallProvider) and group calls
 * (GroupCallProvider).
 *
 *  - Incoming: the device ringtone (+ vibration) via InCallManager, which
 *    uses the RINGTONE audio stream / ambient category, so it never fights
 *    the call's own audio session.
 *  - Outgoing: the standard ringback ("_DTMF_" tone) played on the call
 *    audio route (earpiece/speaker), started together with the call session.
 *
 * Every start is idempotent and every stop is safe to call repeatedly —
 * providers simply call stopAllRinging() on any status change away from
 * ringing (answered / declined / missed / cancelled / failed).
 *
 * Also announces MEDIA_INTERRUPT_EVENT so other audio (voice notes) pauses
 * the moment a call rings or starts.
 */
export const MEDIA_INTERRUPT_EVENT = "KOKOHOR_MEDIA_INTERRUPT";

let incomingOn = false;
let outgoingOn = false;

const VIBRATION = [0, 800, 600];

export function startIncomingRing() {
  if (incomingOn) return;
  incomingOn = true;
  DeviceEventEmitter.emit(MEDIA_INTERRUPT_EVENT, { reason: "call" });
  try {
    // (ringtone, vibratePattern, iOS category, seconds; -1 = until stopped)
    (InCallManager as any).startRingtone("_DEFAULT_", VIBRATION, "playback", 45);
  } catch {
    // Fallback: at least vibrate.
    try {
      Vibration.vibrate(VIBRATION, true);
    } catch {}
  }
}

export function stopIncomingRing() {
  if (!incomingOn) return;
  incomingOn = false;
  try {
    InCallManager.stopRingtone();
  } catch {}
  try {
    Vibration.cancel();
  } catch {}
}

/**
 * Plays ringback while the call is dialing. Must run after
 * InCallManager.start() (the call audio session) — on Android the ringback
 * is a tone on the voice-call stream.
 */
export function startOutgoingRing() {
  if (outgoingOn) return;
  outgoingOn = true;
  DeviceEventEmitter.emit(MEDIA_INTERRUPT_EVENT, { reason: "call" });
  try {
    (InCallManager as any).startRingback("_DTMF_");
  } catch {}
}

export function stopOutgoingRing() {
  if (!outgoingOn) return;
  outgoingOn = false;
  try {
    InCallManager.stopRingback();
  } catch {}
}

export function stopAllRinging() {
  stopIncomingRing();
  stopOutgoingRing();
}
