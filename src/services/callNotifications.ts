import * as Notifications from "expo-notifications";
import notifee, {
    AndroidImportance,
    AndroidCategory,
    AndroidVisibility,
} from "@notifee/react-native";

// Android channel settings (sound, vibration) can't change once created, so
// the ringtone channel has a new id. The old one ("com.kokohor.app.calls")
// played a short notification beep and is deleted on first use.
export const CALL_CHANNEL_ID = "com.kokohor.app.calls.ring.v2";
const OLD_CALL_CHANNEL_IDS = ["com.kokohor.app.calls"];
// assets/sounds/ringtone.mp3 — bundled into res/raw by the expo-notifications
// plugin in app.json; Android refers to it without the extension.
const RINGTONE_SOUND = "ringtone";
const RING_VIBRATION = [300, 700, 300, 700, 300, 700];

let channelReady: Promise<void> | null = null;
function ensureCallChannel() {
    if (!channelReady) {
        channelReady = (async () => {
            await Promise.all(
                OLD_CALL_CHANNEL_IDS.map((id) => notifee.deleteChannel(id).catch(() => { }))
            );
            await notifee.createChannel({
                id: CALL_CHANNEL_ID,
                name: "Incoming Calls",
                importance: AndroidImportance.HIGH,
                visibility: AndroidVisibility.PUBLIC,
                vibration: true,
                vibrationPattern: RING_VIBRATION,
                sound: RINGTONE_SOUND,
                bypassDnd: true,
            });
        })().catch((e) => {
            channelReady = null;
            throw e;
        });
    }
    return channelReady;
}

/** Ring notifications auto-expire, so a missed call can never stay stuck. */
export const RING_NOTIFICATION_TIMEOUT_MS = 40_000; // = server ring timeout

/** A push older than this is a stale call and must not ring. */
export const CALL_STALE_MS = 60_000;

export interface IncomingCallPayload {
    roomId: string;
    callerId: string;
    receiverId: string;
    callerName?: string;
    callerProfilePicture?: string;
    receiverName?: string;
    receiverProfilePicture?: string;
    callType?: "audio" | "video" | string;
    sentAt?: number | string;
}

export const isStaleCall = (p?: Partial<IncomingCallPayload> | null) => {
    const t = Number(p?.sentAt);
    return !!t && Date.now() - t > CALL_STALE_MS;
};

// Notifee only accepts string values in `data`
const toStringMap = (o: Record<string, any>) => {
    const out: Record<string, string> = {};
    Object.entries(o).forEach(([k, v]) => {
        if (v !== undefined && v !== null) out[k] = String(v);
    });
    return out;
};

/**
 * Shows THE incoming-call notification. The notification id is the roomId,
 * so calling this twice for the same call replaces it instead of duplicating.
 */
export async function showIncomingCallNotification(p: IncomingCallPayload) {
    if (!p?.roomId || isStaleCall(p)) return;
    try {
        await ensureCallChannel();

        await notifee.displayNotification({
            id: String(p.roomId),
            title: p.callType === "video" ? "Incoming video call" : "Incoming voice call",
            body: `${p.callerName || "Someone"} is calling you on Kokohor`,
            data: toStringMap(p),
            android: {
                channelId: CALL_CHANNEL_ID,
                category: AndroidCategory.CALL,
                importance: AndroidImportance.HIGH,
                visibility: AndroidVisibility.PUBLIC,
                ongoing: true,
                autoCancel: false,
                loopSound: true, // keeps ringing until answered / declined / timeout
                sound: RINGTONE_SOUND,
                vibrationPattern: RING_VIBRATION,
                showTimestamp: true,
                largeIcon: p.callerProfilePicture || undefined,
                circularLargeIcon: true,
                timeoutAfter: RING_NOTIFICATION_TIMEOUT_MS, // <- fixes "stuck ringing"
                // Lock screen / screen off: wake screen and open full-screen call UI.
                lightUpScreen: true,
                fullScreenAction: { id: "default", launchActivity: "default" },
                pressAction: { id: "default", launchActivity: "default" },
                actions: [
                    {
                        title: "Accept",
                        pressAction: { id: "accept_call", launchActivity: "default" },
                    },
                    { title: "Decline", pressAction: { id: "decline_call" } },
                ],
            },
        });
    } catch (e) {
        console.warn("⚠️ [callNotifications] display error:", e);
    }
}

const readCallData = (n: Notifications.Notification) => {
    const c: any = n.request.content?.data ?? {};
    const remote: any = (n.request.trigger as any)?.remoteMessage?.data ?? {};
    let fromString: any = {};
    const raw = c.dataString ?? remote.dataString;
    if (typeof raw === "string") {
        try { fromString = JSON.parse(raw); } catch { }
    }
    return { ...remote, ...fromString, ...c };
};

/**
 * Removes call notifications that were drawn by the OS / expo-notifications
 * (e.g. the server's FCM push). Our own notifee notification is cancelled by
 * id, but these have other ids, so without this they stay on screen after the
 * call was answered or ended ("two calls" / "stuck ringing").
 */
export async function dismissStrayCallNotifications(roomId?: string | null) {
    try {
        const presented = await Notifications.getPresentedNotificationsAsync();
        const stray = presented.filter((n) => {
            const d = readCallData(n);
            const isCall =
                d.type === "incoming_call" ||
                d.type === "call_cancelled" ||
                d.router === "/call/audio-call" ||
                d.type === "/call/audio-call";
            if (!isCall) return false;
            return !roomId || !d.roomId || String(d.roomId) === String(roomId);
        });
        await Promise.all(
            stray.map((n) =>
                Notifications.dismissNotificationAsync(n.request.identifier)
            )
        );
    } catch (e) {
        console.warn("⚠️ [callNotifications] dismiss stray error:", e);
    }
}

export async function cancelCallNotification(roomId?: string | null) {
    if (!roomId) return;
    try {
        await notifee.cancelNotification(String(roomId));
    } catch (e) {
        console.warn("⚠️ [callNotifications] cancel error:", e);
    }
    dismissStrayCallNotifications(roomId);
}