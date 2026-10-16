import "../polyfill";

import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, useColorScheme, Platform } from "react-native";
import "react-native-reanimated";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as Updates from "expo-updates";
import notifee from "@notifee/react-native";
import { registerVoIPPush } from "expo-callkit-telecom";
import { Provider } from "react-redux";
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
  
} from "@expo-google-fonts/dm-sans";
import { store } from "@/src/redux/store";
import { SpinnerProvider } from "@/src/contexts/SpinnerProvider";
import { SocketProvider } from "@/src/contexts/SocketProvider";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CallProvider, useCall } from "@/src/contexts/CallProvider";
import CallBanner from "@/src/components/Callbanner";
import { isStaleCall } from "@/src/services/callNotifications";

const isCallPush = (data: any) =>
  data?.type === "incoming_call" ||
  data?.type === "/call/audio-call" ||
  data?.router === "/call/audio-call";

const isCancelPush = (data: any) => data?.type === "call_cancelled";

// 1. Notification behaviour: calls and cancels never draw a system banner
//    (our own single incoming-call UI handles it).
try {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as any;
      const silent = isCallPush(data) || isCancelPush(data);

      return {
        shouldShowBanner:
          Platform.OS === "android" ? !silent : !isCancelPush(data),
        shouldShowList: !isCancelPush(data),
        shouldPlaySound: !silent,
        shouldSetBadge: !silent,
      };
    },
  });
} catch (e) {
  console.warn("Notification handler setup error:", e);
}

SplashScreen.preventAutoHideAsync().catch(() => {});

export const unstable_settings = {
  initialRouteName: "(auth)",
};

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const router = useRouter();
  const { handleIncomingCall, handleRemoteEnded, acceptAndOpenCall } =
    useCall();

  // keep the latest functions in refs so listeners don't need re-subscribing
  const callApiRef = useRef({
    handleIncomingCall,
    handleRemoteEnded,
    acceptAndOpenCall,
  });
  callApiRef.current = {
    handleIncomingCall,
    handleRemoteEnded,
    acceptAndOpenCall,
  };

  const [isAppReady, setIsAppReady] = useState(false);

  const notificationListener = useRef<Notifications.EventSubscription | null>(
    null
  );
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  const [loaded, error] = useFonts({
    DMSansRegular: DMSans_400Regular,
    DMSansMedium: DMSans_500Medium,
    DMSansBold: DMSans_700Bold,
  });

  // 2. Expo Updates + reliable splash hide
  useEffect(() => {
    let isMounted = true;

    async function prepareAndCheckUpdates() {
      try {
        if (!__DEV__) {
          const update = await Updates.checkForUpdateAsync();
          if (update.isAvailable) {
            await Updates.fetchUpdateAsync();
            await Updates.reloadAsync();
            return;
          }
        }
      } catch (err) {
        console.warn("Expo Updates check failed safely:", err);
      } finally {
        if (isMounted) {
          setIsAppReady(true);
          await SplashScreen.hideAsync().catch(() => {});
        }
      }
    }

    if (loaded || error) prepareAndCheckUpdates();

    const fallbackTimer = setTimeout(() => {
      if (isMounted) {
        setIsAppReady(true);
        SplashScreen.hideAsync().catch(() => {});
      }
    }, 3000);

    return () => {
      isMounted = false;
      clearTimeout(fallbackTimer);
    };
  }, [loaded, error]);

  // 3. VoIP push token (iOS only, CallKit handles the ringing UI natively)
  useEffect(() => {
    if (Platform.OS === "ios") {
      try {
        registerVoIPPush?.();
      } catch (e) {
        console.warn("VoIP registration error:", e);
      }
    }
  }, []);

  // 4. Android notification channels
  useEffect(() => {
    if (Platform.OS !== "android") return;
    (async () => {
      try {
        await Notifications.setNotificationChannelAsync("default", {
          name: "General Notifications",
          importance: Notifications.AndroidImportance.DEFAULT,
          sound: "default",
          vibrationPattern: [0, 250, 250, 250],
        });
        await Notifications.setNotificationChannelAsync("incoming_calls", {
          name: "Incoming Calls",
          importance: Notifications.AndroidImportance.MAX,
          sound: "ringtone",
          vibrationPattern: [0, 500, 200, 500, 200, 500],
          lightColor: "#FF0000",
          lockscreenVisibility:
            Notifications.AndroidNotificationVisibility.PUBLIC,
          bypassDnd: true,
          enableVibrate: true,
          enableLights: true,
        });
      } catch (err) {
        console.warn("Failed setting up notification channels:", err);
      }
    })();
  }, []);

  // 5. App opened by tapping/accepting the incoming-call notification (cold start)
  useEffect(() => {
    if (Platform.OS !== "android") return;
    (async () => {
      try {
        const initial = await notifee.getInitialNotification();
        const d = initial?.notification?.data as any;
        if (!d?.roomId || isStaleCall(d)) return;

        callApiRef.current.handleIncomingCall(d);
        if (initial?.pressAction?.id === "accept_call") {
          callApiRef.current.acceptAndOpenCall();
        }
      } catch (e) {
        console.warn("getInitialNotification error:", e);
      }
    })();
  }, []);

  // 6. Push listeners (foreground)
  useEffect(() => {
    try {
      notificationListener.current =
        Notifications.addNotificationReceivedListener((notification) => {
          const data = notification.request.content.data as any;

          if (isCancelPush(data) && data?.roomId) {
            callApiRef.current.handleRemoteEnded(String(data.roomId));
            return;
          }

          // Same de-duped entry point the socket uses -> never two ringing UIs
          if (isCallPush(data) && data?.roomId) {
            callApiRef.current.handleIncomingCall(data);
          }
        });

      responseListener.current =
        Notifications.addNotificationResponseReceivedListener((response) => {
          const data = response.notification.request.content.data as any;
          const route = data?.router || data?.type;

          if (
            route === "/messages/chat" ||
            data?.type === "chat_message" ||
            data?.senderName?.toLowerCase().includes("kayotu")
          ) {
            router.push({
              pathname: "/messages/chat",
              params: {
                uuid: data.uuid || data.roomId || "",
                receiverId: data.senderId || data.receiverId,
                receiverName: data.senderName || data.receiverName || "Chat",
                senderId: data.receiverId || data.senderId,
                senderName: data.receiverName || data.senderName,
                receiverProfilePicture: data.senderProfilePicture || "",
                senderProfilePicture: data.receiverProfilePicture || "",
                isOnline: data.isOnline ? String(data.isOnline) : "true",
              },
            });
            return;
          }

          // Tapping an old call notification must NOT reopen a dead call
          if (isCallPush(data)) {
            if (data?.roomId && !isStaleCall(data)) {
              callApiRef.current.handleIncomingCall(data);
            }
            return;
          }

          if (typeof route === "string" && route.startsWith("/")) {
            router.push(route as any);
          }
        });
    } catch (err) {
      console.warn("Notification listener error:", err);
    }

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [router]);

  if (!isAppReady && !loaded && !error) return null;

  const theme = { background: "#fff" };

  return (
    <View style={[styles.rootContainer, { backgroundColor: theme.background }]}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "fade_from_bottom",
        }}
      />
      <StatusBar
        style={isDark ? "light" : "dark"}
        backgroundColor={theme.background}
        translucent={true}
      />
      <CallBanner />
    </View>
  );
}

export default function RootLayout() {
  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <SocketProvider>
          <CallProvider>
            <SpinnerProvider>
              <RootLayoutNav />
            </SpinnerProvider>
          </CallProvider>
        </SocketProvider>
      </SafeAreaProvider>
    </Provider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    position: "relative",
  },
});
