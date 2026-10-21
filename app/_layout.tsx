import "../src/services/Callbackground";

import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Modal,
  useColorScheme,
  Platform,
  Linking,
  AppState,
} from "react-native";
import "react-native-reanimated";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as Updates from "expo-updates";
import * as Application from "expo-application";
import notifee, { EventType, Event } from "@notifee/react-native";
import { registerVoIPPush } from "expo-callkit-telecom";
import { Provider, useDispatch, useSelector } from "react-redux";
import { Ionicons } from "@expo/vector-icons";
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import { store, RootState, AppDispatch } from "@/src/redux/store";

import { SpinnerProvider } from "@/src/contexts/SpinnerProvider";
import { SocketProvider } from "@/src/contexts/SocketProvider";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CallProvider, useCall } from "@/src/contexts/CallProvider";
import CallBanner from "@/src/components/Callbanner";
import {
  IncomingCallPayload,
  isStaleCall,
} from "@/src/services/callNotifications";
import { checkAppUpdate } from "@/src/redux/slices/userSlice";
import { consumePendingAccept } from "@/src/services/Callbackground";

const isCallPush = (data: any) =>
  data?.type === "incoming_call" ||
  data?.type === "/call/audio-call" ||
  data?.router === "/call/audio-call";

const isCancelPush = (data: any) => data?.type === "call_cancelled";

// 1. Notification behaviour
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
  const dispatch = useDispatch<AppDispatch>();
  const { appUpdateInfo } = useSelector((state: RootState) => state.user);

  const { handleIncomingCall, handleRemoteEnded, acceptAndOpenCall, callInfo } =
    useCall();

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
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  const notificationListener = useRef<Notifications.EventSubscription | null>(
    null
  );
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  const isAppInFocusRef = useRef(true);
  const shownCallsRef = useRef<Set<string>>(new Set());

  const [loaded, error] = useFonts({
    DMSansRegular: DMSans_400Regular,
    DMSansMedium: DMSans_500Medium,
    DMSansBold: DMSans_700Bold,
  });

  // 2. Fire Check App Updates immediately when app loads alongside font/splash routines
  useEffect(() => {
    let isMounted = true;

    async function prepareAndCheckUpdates() {
      try {
        const rawVersion = Application.nativeApplicationVersion || "31";
        const currentVersion = Number(rawVersion) || 31;
        const currentPlatform = Platform.OS; // "android" or "ios"

        console.warn(rawVersion, 'rawVersionrawVersionrawVersion')
        await dispatch(
          checkAppUpdate({
            platform: currentPlatform,
            currentVersion,
          })
        );

        if (!__DEV__) {
          const update = await Updates.checkForUpdateAsync();
          if (update.isAvailable) {
            await Updates.fetchUpdateAsync();
            await Updates.reloadAsync();
            return;
          }
        }
      } catch (err) {
        console.warn("Updates check failed safely:", err);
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
  }, [loaded, error, dispatch]);

  // 3. Numerical Version Verification for Bottom Modal Trigger
  useEffect(() => {
    if (appUpdateInfo) {
      const rawVersion = Application.nativeApplicationVersion || "28";
      const currentVersionNum = Number(rawVersion) || 28;
      const latestVersionNum = Number(appUpdateInfo.latestVersion) || 0;

      if (appUpdateInfo.hasUpdate || latestVersionNum > currentVersionNum) {
        setShowUpdateModal(true);
      }
    }
  }, [appUpdateInfo]);

  // VoIP push token (iOS only)
  useEffect(() => {
    if (Platform.OS === "ios") {
      try {
        registerVoIPPush?.();
      } catch (e) {
        console.warn("VoIP registration error:", e);
      }
    }
  }, []);

  // Android notification channels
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

  // Handle Cold Start and Background-to-Active Call Accept & Incoming Call sync
  useEffect(() => {
    const check = () => {
      const data = consumePendingAccept();
      if (!data?.roomId || isStaleCall(data)) return;
      isAppInFocusRef.current = true;
      if (callInfo?.roomId !== data.roomId) {
        shownCallsRef.current.delete(data.roomId);
        callApiRef.current.handleIncomingCall(
          data as unknown as IncomingCallPayload
        );
      }
      if (callInfo?.roomId === data.roomId) {
        callApiRef.current.acceptAndOpenCall();
      }
    };

    check(); // App opened by tapping Answer

    // Fallback if background handler's state didn't reach this JS context yet
    notifee.getInitialNotification().then((init) => {
      const d = init?.notification?.data as Record<string, string> | undefined;
      if (!d?.roomId || isStaleCall(d as any)) return;
      isAppInFocusRef.current = true;
      shownCallsRef.current.delete(d.roomId);
      callApiRef.current.handleIncomingCall(
        d as unknown as IncomingCallPayload
      );
      if (init?.pressAction?.id === "accept_call") {
        callApiRef.current.acceptAndOpenCall();
      }
    });

    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check();
    });
    return () => sub.remove();
  }, [callInfo?.roomId]);

  // Push listeners (foreground)
  useEffect(() => {
    try {
      notificationListener.current =
        Notifications.addNotificationReceivedListener((notification) => {
          const data = notification.request.content.data as any;

          if (isCancelPush(data) && data?.roomId) {
            callApiRef.current.handleRemoteEnded(String(data.roomId));
            return;
          }

          if (isCallPush(data) && data?.roomId && !isStaleCall(data)) {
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

      {/* Persistent Bottom Modal for App Updates */}
      <Modal
        visible={showUpdateModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => {
          if (!appUpdateInfo?.forceUpdate) {
            // allow closing if not forced
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.bottomModalContainer}>
            <View style={styles.modalIndicator} />

            <Ionicons
              name="rocket-outline"
              size={48}
              color="#000"
              style={{ marginBottom: 16, marginTop: 12 }}
            />
            <View style={styles.modalTitleRow}>
              <Text style={styles.modalTitle}>
                {appUpdateInfo?.title || "New Version Available!"}
              </Text>
            </View>

            <Text style={styles.modalDescription}>
              {appUpdateInfo?.description ||
                "A newer, improved version of Kokohor is available. Please update your app to continue."}
            </Text>

            <TouchableOpacity
              style={styles.updateButton}
              onPress={() => {
                if (appUpdateInfo?.updateUrl) {
                  Linking.openURL(appUpdateInfo.updateUrl);
                }
              }}
            >
              <Ionicons
                name="cloud-download-outline"
                size={20}
                color="#0F172A"
                style={{ marginRight: 8 }}
              />
              <Text style={styles.updateButtonText}>Update Now</Text>
            </TouchableOpacity>

            {!appUpdateInfo?.forceUpdate && (
              <TouchableOpacity
                style={styles.laterButton}
                onPress={() => setShowUpdateModal(false)}
              >
                <Text style={styles.laterButtonText}>Later</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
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
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "flex-end",
  },
  bottomModalContainer: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 40,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 10,
  },
  modalIndicator: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    marginBottom: 20,
  },
  modalTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  modalTitle: {
    fontFamily: "DMSansBold",
    fontSize: 20,
    color: "#0F172A",
    textAlign: "center",
  },
  modalDescription: {
    fontFamily: "DMSansRegular",
    fontSize: 15,
    color: "#475569",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
  },
  updateButton: {
    width: "100%",
    backgroundColor: "#FFC107",
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 48,
    marginTop: 12,
  },
  updateButtonText: {
    fontFamily: "DMSansBold",
    fontSize: 16,
    color: "#0F172A",
  },
  laterButton: {
    width: "100%",
    paddingVertical: 12,
    alignItems: "center",
  },
  laterButtonText: {
    fontFamily: "DMSansMedium",
    fontSize: 15,
    color: "#64748B",
  },
});
