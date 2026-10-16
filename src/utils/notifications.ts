import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// Configure local notification display rules globally
Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
    }),
});

/**
 * Creates a MAX-importance notification channel required on Android 8.0+
 * for heads-up high-priority incoming call alerts.
 */
export async function setupIncomingCallChannel() {
    if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("incoming-calls", {
            name: "Incoming Calls",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 500, 500, 500],
            lightColor: "#FBBF24",
            sound: "default",
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
            bypassDnd: true,
        });
    }
}

/**
 * Triggers an immediate local high-priority heads-up notification for incoming calls.
 */
export async function triggerIncomingCallNotification(
    callerName: string,
    roomId: string,
    callerId?: string
): Promise<string | null> {
    try {
        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;

        if (existingStatus !== "granted") {
            const { status } = await Notifications.requestPermissionsAsync();
            finalStatus = status;
        }

        if (finalStatus !== "granted") {
            console.log("[Notification] Permission for call notifications was denied.");
            return null;
        }

        await setupIncomingCallChannel();

        const notificationId = await Notifications.scheduleNotificationAsync({
            content: {
                title: "Incoming Audio Call 📞",
                body: `${callerName || "Someone"} is calling you...`,
                data: {
                    roomId,
                    callerId,
                    type: "INCOMING_CALL",
                },
                sound: true,
                priority: Notifications.AndroidNotificationPriority.MAX,
                ...(Platform.OS === "android" && {
                    channelId: "incoming-calls",
                }),
            },
            trigger: null, // Displays immediately
        });

        console.log("[Notification] Scheduled call notification ID:", notificationId);
        return notificationId;
    } catch (error) {
        console.log("[Notification] Error triggering incoming call notification:", error);
        return null;
    }
}

/**
 * Dismisses an active call notification by ID.
 */
export async function dismissIncomingCallNotification(notificationId: string) {
    try {
        await Notifications.dismissNotificationAsync(notificationId);
        console.log("[Notification] Dismissed notification ID:", notificationId);
    } catch (error) {
        console.log("[Notification] Error dismissing notification:", error);
    }
}