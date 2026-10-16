import Constants from "expo-constants";

async function getExpoPushTokenAsync(): Promise<string | null> {
    if (!Device.isDevice) {
        console.warn(
            "[PushToken] Push notifications require a physical device (not a simulator/emulator)."
        );
        return null;
    }

    try {
        // Android: the notification channel must exist BEFORE requesting
        // permission / generating a token, otherwise notifications can fail
        // to display even if the token itself comes back fine.
        if (Platform.OS === "android") {
            await Notifications.setNotificationChannelAsync("default", {
                name: "default",
                importance: Notifications.AndroidImportance.MAX,
                vibrationPattern: [0, 250, 250, 250],
                lightColor: "#FF231F7C",
                sound: "default",
            });
        }

        // Android 13+ (API 33+) requires POST_NOTIFICATIONS to be granted
        // at runtime — this call covers both platforms.
        const { status: existingStatus } =
            await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;

        if (existingStatus !== "granted") {
            const { status } = await Notifications.requestPermissionsAsync();
            finalStatus = status;
        }

        if (finalStatus !== "granted") {
            console.warn(
                `[PushToken] Permission not granted (status: ${finalStatus}).`
            );
            return null;
        }

        // Prefer the projectId from app config; fall back to the hardcoded one
        // only if config lookup fails.
        const projectId =
            Constants?.expoConfig?.extra?.eas?.projectId ??
            (Constants as any)?.easConfig?.projectId ??
            "2fd816d8-3a52-468a-8214-feaafe2ed91c";

        if (!projectId) {
            console.warn(
                "[PushToken] No projectId found — check app.json/eas.json (extra.eas.projectId)."
            );
            return null;
        }

        const tokenData = await Notifications.getExpoPushTokenAsync({
            projectId,
        });

        return tokenData.data;
    } catch (error: any) {
        // On Android this most often throws because either:
        //  (a) you're running in Expo Go on SDK 53+ — Android remote push was
        //      removed there; you need a dev/production build, or
        //  (b) FCM credentials aren't set up for this project in EAS
        //      (run `eas credentials` → Android → Push Notifications).
        console.warn(
            "[PushToken] Error retrieving token:",
            error?.message ?? JSON.stringify(error)
        );
        return null;
    }
}