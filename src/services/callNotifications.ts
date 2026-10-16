import notifee, {
    AndroidImportance,
    AndroidCategory,
    AndroidVisibility,
} from "@notifee/react-native";

export const CALL_CHANNEL_ID = "com.kokohor.app.calls";

/** Ring notifications auto-expire, so a missed call can never stay stuck. */
export const RING_NOTIFICATION_TIMEOUT_MS = 45_000;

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
        await notifee.createChannel({
            id: CALL_CHANNEL_ID,
            name: "Incoming Calls",
            importance: AndroidImportance.HIGH,
            visibility: AndroidVisibility.PUBLIC,
            vibration: true,
            sound: "default",
        });

        await notifee.displayNotification({
            id: String(p.roomId),
            title: "Incoming Call",
            body: `${p.callerName || "Someone"} is calling...`,
            data: toStringMap(p),
            android: {
                channelId: CALL_CHANNEL_ID,
                category: AndroidCategory.CALL,
                importance: AndroidImportance.HIGH,
                visibility: AndroidVisibility.PUBLIC,
                ongoing: true,
                autoCancel: false,
                loopSound: true,
                timeoutAfter: RING_NOTIFICATION_TIMEOUT_MS, // <- fixes "stuck ringing"
                fullScreenAction: { id: "default" },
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

export async function cancelCallNotification(roomId?: string | null) {
    if (!roomId) return;
    try {
        await notifee.cancelNotification(String(roomId));
    } catch (e) {
        console.warn("⚠️ [callNotifications] cancel error:", e);
    }
}