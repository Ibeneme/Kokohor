import { Platform, NativeModules, AppState } from "react-native";
import { router } from "expo-router";

let RNCallKeep: any = null;

if (Platform.OS !== "web" && NativeModules.RNCallKeep) {
    try {
        RNCallKeep = require("react-native-callkeep").default;
    } catch (e) {
        console.warn("CallKeep require failed", e);
    }
}

// Store pending call data so answerCall can navigate
let pendingCallData: {
    roomId: string;
    callerId: string;
    receiverId: string;
    callerName: string;
    receiverName?: string;
    receiverProfilePicture?: string;
} | null = null;

const options = {
    ios: {
        appName: "Kokohor",
        supportsVideo: false,
        maximumCallGroups: "1",
        maximumCallsPerCallGroup: "1",
    },
    android: {
        alertTitle: "Permissions required",
        alertDescription:
            "Kokohor needs access to your phone account to show incoming family calls.",
        cancelButton: "Cancel",
        okButton: "OK",
        imageName: "phone_account_icon",
        additionalPermissions: [],
        foregroundService: {
            channelId: "com.kokohor.app.call",
            channelName: "Calls",
            notificationTitle: "Call in progress",
        },
    },
};

export const setupCallKeep = async () => {
    if (!RNCallKeep) {
        console.warn(
            "CallKeep native module not available (Expo Go / web / missing build)"
        );
        return;
    }

    try {
        await RNCallKeep.setup(options);
        RNCallKeep.setAvailable(true);

        if (Platform.OS === "android") {
            RNCallKeep.registerPhoneAccount(options);
            RNCallKeep.setAvailable(true);
        }

        registerCallKeepEvents();
        console.log("✅ CallKeep setup completed");
    } catch (err) {
        console.error("❌ CallKeep setup error:", err);
    }
};

export const registerCallKeepEvents = () => {
    if (!RNCallKeep) return;

    // Clean previous listeners to avoid duplicates
    try {
        RNCallKeep.removeEventListener("answerCall");
        RNCallKeep.removeEventListener("endCall");
        RNCallKeep.removeEventListener("didDisplayIncomingCall");
    } catch (_) { }

    RNCallKeep.addEventListener("answerCall", ({ callUUID }: any) => {
        console.log("CallKeep: user answered", callUUID);

        if (pendingCallData) {
            const data = pendingCallData;
            pendingCallData = null;

            // Navigate to the call screen as the receiver
            router.push({
                pathname: "/call/audio-call",
                params: {
                    roomId: data.roomId,
                    callerId: data.callerId,
                    receiverId: data.receiverId,
                    receiverName: data.callerName || "Caller",
                    receiverProfilePicture: data.receiverProfilePicture || "",
                    isCaller: "false",
                },
            });
        }
    });

    RNCallKeep.addEventListener("endCall", ({ callUUID }: any) => {
        console.log("CallKeep: user ended / declined", callUUID);
        pendingCallData = null;
        // The AudioCallScreen will also emit end-call when it unmounts / ends
    });

    RNCallKeep.addEventListener("didDisplayIncomingCall", (data: any) => {
        console.log("CallKeep: didDisplayIncomingCall", data);
    });
};

export const displayIncomingCall = (
    uuid: string,
    callerName: string,
    callData: {
        roomId: string;
        callerId: string;
        receiverId: string;
        callerName: string;
        receiverProfilePicture?: string;
    },
    handle = callerName
) => {
    if (!RNCallKeep) {
        console.warn("CallKeep not available – falling back to direct navigation");
        // Fallback: just open the call screen
        router.push({
            pathname: "/call/audio-call",
            params: {
                roomId: callData.roomId,
                callerId: callData.callerId,
                receiverId: callData.receiverId,
                receiverName: callerName,
                receiverProfilePicture: callData.receiverProfilePicture || "",
                isCaller: "false",
            },
        });
        return;
    }

    pendingCallData = callData;

    RNCallKeep.displayIncomingCall(
        uuid,
        handle,
        callerName,
        "generic",
        false // hasVideo
    );
};

export const endCallKeep = (uuid: string) => {
    if (!RNCallKeep) return;
    try {
        RNCallKeep.endCall(uuid);
    } catch (e) {
        console.warn("endCallKeep error", e);
    }
};

export const endAllCalls = () => {
    if (!RNCallKeep) return;
    try {
        RNCallKeep.endAllCalls();
    } catch (e) {
        console.warn("endAllCalls error", e);
    }
};

export const setCallKeepAvailable = (available: boolean) => {
    if (!RNCallKeep) return;
    RNCallKeep.setAvailable(available);
};