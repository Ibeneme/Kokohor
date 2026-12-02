/**
 * Runs when the app is in the background or killed.
 * Must be imported at the very top level (see index.js).
 */
import notifee, { EventType } from "@notifee/react-native";
import * as TaskManager from "expo-task-manager";
import * as Notifications from "expo-notifications";
import io from "socket.io-client";
import { BASE_SOCKET } from "@/src/redux/services/config";
import { getAuthToken } from "@/src/redux/services/secureStore";
import {
    IncomingCallPayload,
    showIncomingCallNotification,
    cancelCallNotification,
    isStaleCall,
} from "@/src/services/callNotifications";

import { registerCallForegroundService } from "@/src/services/callForegroundService";

// notifee requires the foreground-service runner to be registered at module
// load, before any call starts one (src/services/callForegroundService.ts).
registerCallForegroundService();

const CALL_PUSH_TASK = "KOKOHOR_CALL_PUSH_TASK";

// A "call_cancelled" push can overtake the "incoming_call" push (Doze / slow
// delivery). Remember cancels so a late ring for an already-ended call is dropped.
const cancelledRooms = new Map<string, number>();

// Set when "Accept" is pressed while the app is in the background.
// The provider reads it when the app comes to the foreground.
let pendingAcceptData: Record<string, string> | null = null;

/** Returns the full payload of the call that was accepted in the background. */
export const consumePendingAccept = (): Record<string, string> | null => {
    const r = pendingAcceptData;
    pendingAcceptData = null;
    return r;
};

/** Tell the server the call ended, without needing the full app/socket stack. */
function emitEndCallOnce(data: {
    roomId: string;
    callerId?: string;
    receiverId?: string;
}) {
    try {
        const s = io(BASE_SOCKET, {
            transports: ["websocket"],
            reconnection: false,
            auth: (cb: (d: object) => void) => {
                getAuthToken()
                    .then((token) => cb({ token: token || "" }))
                    .catch(() => cb({}));
            },
        });
        const done = () => s.disconnect();
        s.on("connect", () => {
            s.emit("kookohor-end-call", data);
            setTimeout(done, 600);
        });
        setTimeout(done, 5000);
    } catch (e) {
        console.warn("⚠️ [callBackground] end-call emit failed:", e);
    }
}

/**
 * Finds the call payload inside whatever the background task receives.
 *
 * A push sent through Expo's push service reaches Android as FCM data like
 *   { experienceId, scopeKey, title, message, body: "<JSON of our data>" }
 * and expo-notifications hands the task either that map, or it serialised
 * again as `dataString`. The old parser only looked one level deep, so it
 * never saw `type: "incoming_call"` (it was inside `body`) and the call
 * notification was never shown — the phone didn't ring when the app was
 * closed. This unwraps every known layer until it finds the payload.
 */
const asObject = (v: any): any => {
    if (typeof v === "string") {
        const t = v.trim();
        if (t.startsWith("{")) {
            try {
                return JSON.parse(t);
            } catch { }
        }
        return null;
    }
    return v && typeof v === "object" ? v : null;
};

const parseTaskData = (taskData: any): Record<string, any> => {
    const seen = new Set<any>();
    const queue: any[] = [taskData];
    while (queue.length) {
        const cur = asObject(queue.shift());
        if (!cur || seen.has(cur)) continue;
        seen.add(cur);
        if (typeof cur.type === "string" && cur.roomId) return cur;
        // Known wrappers, most specific first.
        queue.push(
            cur.body,
            cur.dataString,
            cur.data,
            cur.payload,
            cur.notification?.request?.content?.data,
            cur.notification?.data,
            cur.remoteMessage?.data
        );
    }
    return {};
};

TaskManager.defineTask(CALL_PUSH_TASK, async ({ data, error }: any) => {
    if (error) return;
    const payload = parseTaskData(data);

    if (payload?.type === "incoming_call" && payload?.roomId) {
        if (isStaleCall(payload)) return;
        const cancelledAt = cancelledRooms.get(String(payload.roomId));
        const sentAt = Number(payload.sentAt) || 0;
        if (cancelledAt && sentAt <= cancelledAt) return; // already ended
        await showIncomingCallNotification(payload as IncomingCallPayload);
    } else if (payload?.type === "call_cancelled" && payload?.roomId) {
        const rid = String(payload.roomId);
        cancelledRooms.set(rid, Number(payload.sentAt) || Date.now());
        setTimeout(() => cancelledRooms.delete(rid), 120_000);
        await cancelCallNotification(rid);
    }
});

Notifications.registerTaskAsync(CALL_PUSH_TASK).catch(() => { });

notifee.onBackgroundEvent(async ({ type, detail }) => {
    if (type !== EventType.ACTION_PRESS) return;
    const d = (detail.notification?.data ?? {}) as Record<string, string>;
    const roomId = d.roomId;
    if (!roomId) return;

    if (detail.pressAction?.id === "decline_call") {
        await cancelCallNotification(roomId);
        emitEndCallOnce({
            roomId,
            callerId: d.callerId,
            receiverId: d.receiverId,
        });
    } else if (detail.pressAction?.id === "accept_call") {
        // App is being launched by the action; the provider finishes the accept.
        pendingAcceptData = d;
    }
});