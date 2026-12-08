/**
 * iOS system-call bridge (CallKit, through expo-callkit-telecom).
 *
 * Two separate problems are solved here, both iOS-only:
 *
 * 1. NO AUDIO. expo-callkit-telecom switches WebRTC to *manual audio* the
 *    moment the app launches (its AppDelegate subscriber does it), and only
 *    turns the audio unit on when CallKit activates the audio session for a
 *    call it knows about. The app never told CallKit about its calls, so on
 *    iPhone every call — 1-1 and group — negotiated fine and then carried no
 *    sound in either direction. Every call now has a CallKit session
 *    (`beginSystemCall`), which is what switches the microphone and speaker
 *    on.
 *
 * 2. NO RINGING when the app is closed, in the background or the phone is
 *    locked. iOS only wakes an app for a VoIP push, which the module turns
 *    into the native incoming-call screen. The device's VoIP token is now
 *    sent to the server (`syncVoipToken`), and the answer / decline buttons
 *    on that screen are wired to the app's own call flow (`initSystemCalls`).
 *
 * Android is untouched by this file: it has no manual-audio mode and rings
 * through its own full-screen call notification (callNotifications.ts).
 * Every function is a safe no-op there, and anywhere the native module is
 * missing (Expo Go, web).
 */
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axiosInstance from "@/src/redux/services/axiosInstance";
import type { IncomingCallPayload } from "@/src/services/callNotifications";

type CallsModule = typeof import("expo-callkit-telecom");

let Calls: CallsModule | null = null;
if (Platform.OS === "ios") {
  try {
    Calls = require("expo-callkit-telecom");
  } catch (e) {
    console.warn("[systemCall] expo-callkit-telecom unavailable:", e);
  }
}

export const systemCallsAvailable = !!Calls;

/**
 * OFF unless the server says it can send VoIP pushes (APNs key configured).
 *
 * Without that key an iPhone cannot ring through CallKit anyway, so there
 * is nothing to gain from involving CallKit — and calls must keep behaving
 * exactly as they did before this file existed. The flag comes back from
 * POST /users/voip-token (`voipEnabled`) and is remembered between launches
 * so a call answered from a closed app is still handled.
 */
const ENABLED_KEY = "kokohor:systemCallsEnabled";
let enabled = false;
if (Calls) {
  AsyncStorage.getItem(ENABLED_KEY)
    .then((v) => {
      if (v === "1") enabled = true;
    })
    .catch(() => {});
}
function setEnabled(next: boolean) {
  enabled = next;
  AsyncStorage.setItem(ENABLED_KEY, next ? "1" : "0").catch(() => {});
}
export const systemCallsEnabled = () => !!Calls && enabled;

interface Entry {
  id: string;
  incoming: boolean;
  /** Set once the user answered on the system screen; fulfilled on connect. */
  requestId?: string;
  connected?: boolean;
  payload?: IncomingCallPayload;
}

/** Our call key (1-1: the room id; group: "group:<id>") → CallKit session. */
const entries = new Map<string, Entry>();
/** Keys we ended ourselves, so the resulting "ended" event is not echoed. */
const endingIds = new Set<string>();

export interface SystemCallHandlers {
  /** The user pressed Answer on the system call screen. */
  onAnswer: (payload: IncomingCallPayload) => void;
  /** The user pressed Decline / End on the system call screen. */
  onEnd: (roomId: string, payload?: IncomingCallPayload) => void;
  /** The user pressed Mute on the system call screen. */
  onMute?: (muted: boolean) => void;
}

let handlers: SystemCallHandlers | null = null;

const keyOf = (id: string) => {
  for (const [key, e] of entries) if (e.id === id) return key;
  return null;
};

/** Rebuilds our call payload from what the VoIP push carried. */
function payloadFromSession(session: any): IncomingCallPayload | null {
  const ev = session?.incomingCallEvent;
  if (!ev?.serverCallId) return null;
  const m = (ev.metadata || {}) as Record<string, string>;
  return {
    roomId: String(m.roomId || ev.serverCallId),
    callerId: String(m.callerId || ev.caller?.id || ""),
    receiverId: String(m.receiverId || ""),
    callerName: m.callerName || ev.caller?.displayName,
    callerProfilePicture: m.callerProfilePicture || ev.caller?.avatarUrl,
    receiverName: m.receiverName,
    receiverProfilePicture: m.receiverProfilePicture,
    callType: m.callType || (ev.hasVideo ? "video" : "audio"),
    sentAt: m.sentAt,
  };
}

function adopt(session: any): string | null {
  if (!session?.id || session.origin !== "incoming") return null;
  const payload = payloadFromSession(session);
  if (!payload) return null;
  const existing = entries.get(payload.roomId);
  entries.set(payload.roomId, {
    ...existing,
    id: session.id,
    incoming: true,
    payload,
  });
  return payload.roomId;
}

/**
 * Wires the system call screen to the app. Call once (CallProvider does).
 * Events from a cold start — the app was closed and the user answered on the
 * lock screen — are queued natively and delivered as soon as this runs.
 */
export function initSystemCalls(h: SystemCallHandlers): () => void {
  handlers = h;
  if (!Calls) return () => {};
  const subs: { remove: () => void }[] = [];
  try {
    subs.push(
      Calls.addCallSessionAddedListener(({ session }) => {
        adopt(session);
      }),
      Calls.addCallAnsweredListener(async ({ id, requestId }) => {
        let key = keyOf(id);
        if (!key) {
          const session = await Calls!.getActiveCallSession().catch(() => null);
          if (session?.id === id) key = adopt(session);
        }
        const entry = key ? entries.get(key) : null;
        if (!key || !entry?.payload) {
          // Nothing we can connect: let CallKit close the call cleanly.
          Calls!.failIncomingCallConnected(id, requestId).catch(() => {});
          return;
        }
        entry.requestId = requestId;
        handlers?.onAnswer(entry.payload);
      }),
      Calls.addCallEndedListener(({ id, session }) => {
        const key = keyOf(id) ?? adopt(session);
        if (endingIds.delete(id)) {
          if (key) entries.delete(key);
          return; // we ended it ourselves
        }
        if (!key) return;
        const entry = entries.get(key);
        entries.delete(key);
        handlers?.onEnd(key, entry?.payload);
      }),
      Calls.addCallSessionRemovedListener(({ id }) => {
        const key = keyOf(id);
        if (key) entries.delete(key);
        endingIds.delete(id);
      }),
      Calls.addSetMutedActionListener(({ isMuted }) => {
        handlers?.onMute?.(!!isMuted);
      })
    );
    // A call that was already ringing (or answered) before JS started.
    Calls.getActiveCallSession()
      .then((session) => {
        if (session) adopt(session);
      })
      .catch(() => {});
  } catch (e) {
    console.warn("[systemCall] init failed:", e);
  }
  return () => subs.forEach((s) => s.remove());
}

/** True if the system is already showing / holding a call for this key. */
export const hasSystemCall = (key: string) => entries.has(key);

/**
 * Makes sure a CallKit session exists for a call the app is about to
 * connect, which is what turns the microphone and speaker on (see the note
 * at the top). A call that came in through the system call screen already
 * has one; anything else — an outgoing call, a call answered on the in-app
 * ringing screen, a group call — is registered here.
 */
export async function beginSystemCall(
  key: string,
  peer: { id: string; name?: string; avatar?: string },
  hasVideo: boolean
): Promise<void> {
  if (!Calls || !enabled || entries.has(key)) return;
  // Reserve the key first so two quick calls cannot both register.
  entries.set(key, { id: "", incoming: false });
  try {
    const id = await Calls.startOutgoingCall(
      {
        id: String(peer.id || key),
        displayName: peer.name || "Kokohor",
        ...(peer.avatar ? { avatarUrl: peer.avatar } : {}),
      },
      { hasVideo }
    );
    const entry = entries.get(key);
    if (!entry || entry.id) {
      // The call ended while CallKit was still accepting it.
      endingIds.add(id);
      Calls.endCall(id).catch(() => {});
      return;
    }
    entry.id = id;
    if (entry.connected) Calls.reportOutgoingCallConnected(id).catch(() => {});
  } catch (e) {
    entries.delete(key);
    console.warn("[systemCall] could not start the system call:", e);
  }
}

/** Media is flowing: stops the system "connecting" state / answer spinner. */
export function markSystemCallConnected(key: string) {
  if (!Calls) return;
  const entry = entries.get(key);
  if (!entry || entry.connected) return;
  entry.connected = true;
  try {
    if (entry.incoming) {
      if (entry.requestId) {
        Calls.fulfillIncomingCallConnected(entry.requestId).catch(() => {});
      }
    } else if (entry.id) {
      Calls.reportOutgoingCallConnected(entry.id).catch(() => {});
    }
  } catch {}
}

/**
 * Closes the system call. `remote` = the other side ended it or it was never
 * answered, which CallKit records differently from the user hanging up.
 */
export function endSystemCall(key?: string | null, remote = false) {
  if (!Calls || !key) return;
  const entry = entries.get(key);
  if (!entry) return;
  entries.delete(key);
  if (!entry.id) return; // still being created; beginSystemCall ends it
  endingIds.add(entry.id);
  try {
    if (remote) {
      Calls.reportCallEnded(
        entry.id,
        entry.incoming && !entry.requestId ? "unanswered" : "remoteEnded"
      ).catch(() => {});
    } else {
      Calls.endCall(entry.id).catch(() => {});
    }
  } catch {}
}

/**
 * Shows the system incoming-call screen for a call that reached the app over
 * its socket while it is not on screen (background, screen locked). A call
 * the VoIP push already reported is not reported twice.
 */
export async function reportSystemIncoming(
  p: IncomingCallPayload & { eventId?: string }
): Promise<boolean> {
  if (!Calls || !enabled || !p?.roomId) return false;
  const roomId = String(p.roomId);
  if (entries.has(roomId)) return true;
  try {
    const active = await Calls.getActiveCallSession().catch(() => null);
    if (active) {
      // Either this very call (reported natively by the push) or another
      // call in progress — never stack a second system call on top.
      return adopt(active) === roomId;
    }
    const metadata: Record<string, string> = {};
    Object.entries(p).forEach(([k, v]) => {
      if (v !== undefined && v !== null) metadata[k] = String(v);
    });
    entries.set(roomId, { id: "", incoming: true, payload: { ...p, roomId } });
    await Calls.reportIncomingCall({
      eventId: p.eventId || uuidv4(),
      serverCallId: roomId,
      hasVideo: p.callType === "video",
      startedAt: new Date(Number(p.sentAt) || Date.now()).toISOString(),
      caller: {
        id: String(p.callerId),
        displayName: p.callerName || "Kokohor",
        ...(p.callerProfilePicture ? { avatarUrl: p.callerProfilePicture } : {}),
      },
      metadata,
    });
    // The session-added listener fills in the CallKit id.
    return true;
  } catch (e) {
    const entry = entries.get(roomId);
    if (entry && !entry.id) entries.delete(roomId);
    console.warn("[systemCall] could not report the incoming call:", e);
    return false;
  }
}

function uuidv4() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* ───────────────────────────── VoIP token ─────────────────────────────── */

let lastSentToken: string | null = null;

async function sendToken(token?: string | null, type?: string) {
  if (!token || token === lastSentToken) return;
  try {
    const res = await axiosInstance.post("/users/voip-token", {
      voipPushToken: token,
      type: type || "APNS_VOIP",
    });
    lastSentToken = token;
    setEnabled(res.data?.voipEnabled === true);
  } catch (e: any) {
    console.warn("[systemCall] VoIP token not saved:", e?.message || e);
  }
}

/**
 * Registers for VoIP pushes and keeps the server's copy of the token
 * current. Call when a user is signed in; returns an unsubscribe.
 *
 * Previously the app registered with PushKit but never sent the token
 * anywhere, so the server had nothing to ring a closed iPhone with.
 */
export function syncVoipToken(): () => void {
  if (!Calls) return () => {};
  try {
    Calls.registerVoIPPush();
    const current = Calls.getVoIPPushToken();
    if (current?.token) sendToken(current.token, current.type);
    const sub = Calls.addVoIPPushTokenUpdatedListener((e) => {
      sendToken(e.token, e.type);
    });
    return () => sub.remove();
  } catch (e) {
    console.warn("[systemCall] VoIP registration failed:", e);
    return () => {};
  }
}

/** Forget the cached token on sign-out so the next account re-registers it. */
export function resetVoipTokenCache() {
  lastSentToken = null;
}
