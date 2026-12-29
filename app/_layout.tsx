import "../src/services/Callbackground";
import "../global.css";

import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Platform,
  Linking,
  AppState,
  DeviceEventEmitter,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import "react-native-reanimated";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import * as Updates from "expo-updates";
import notifee, { EventType, Event } from "@notifee/react-native";
import { resetVoipTokenCache, syncVoipToken } from "@/src/services/systemCall";
import { consumePendingLink } from "@/src/services/deepLinks";
import {
  claimPendingReferral,
  resolveDeferredReferral,
} from "@/src/services/referral";
import { Provider, useDispatch, useSelector } from "react-redux";
import { Ionicons } from "@expo/vector-icons";
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import {
  BricolageGrotesque_400Regular,
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from "@expo-google-fonts/bricolage-grotesque";
import { store, RootState, AppDispatch } from "@/src/redux/store";

import { SpinnerProvider } from "@/src/contexts/SpinnerProvider";
import { SocketProvider } from "@/src/contexts/SocketProvider";
import {
  SafeAreaProvider,
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { CallProvider, useCall } from "@/src/contexts/CallProvider";
import { GroupCallProvider } from "@/src/contexts/GroupCallProvider";
import { ThemeProvider, useTheme } from "@/src/contexts/ThemeProvider";
import CallBanner from "@/src/components/Callbanner";
import IncomingCallScreen from "@/src/components/IncomingCallScreen";
import { DesktopFrame } from "@/src/components/DesktopFrame";
import AnnouncementBanner from "@/src/components/AnnouncementBanner";
import ViewOnlyBanner from "@/src/components/ViewOnlyBanner";
import ChildGuard from "@/src/components/ChildGuard";
import {
  TopBannerProvider,
  useTopBanner,
} from "@/src/contexts/TopBannerProvider";
import { CallAvailabilityProvider } from "@/src/contexts/CallAvailabilityProvider";
import { FeatureFlagsProvider } from "@/src/contexts/FeatureFlagsProvider";
import { NetworkProvider } from "@/src/contexts/NetworkProvider";
import { OutboxProvider } from "@/src/contexts/OutboxProvider";
import { NotesSyncBridge } from "@/src/contexts/NotesSyncBridge";
import OfflineBanner from "@/src/components/OfflineBanner";
import { hydrateStore } from "@/src/redux/offlinePersist";
import { purgeStaleVersions } from "@/src/services/offlineCache";
import {
  IncomingCallPayload,
  isStaleCall,
} from "@/src/services/callNotifications";
import { checkAppUpdate } from "@/src/redux/slices/userSlice";
import { consumePendingAccept } from "@/src/services/Callbackground";
import {
  InAppBannerProvider,
  IN_APP_BANNER_EVENT,
} from "@/src/components/InAppBanner";
import { VoicePlayerProvider } from "@/src/contexts/VoicePlayerProvider";
import { DialogProvider } from "@/src/ui/Dialog";
import { NavBarSafeArea } from "@/src/ui/NavBarSafeArea";
import {
  ensureAndroidChannels,
  registerPushTokenWithServer,
} from "@/src/services/pushSetup";
import { onWebNotificationOpened } from "@/src/services/webPush";
import { hrefForNotification } from "@/src/utils/notificationRouting";
import { getAppVersion } from "@/src/utils/appVersion";

import { makeThemedStyles } from "@/src/theme/themed";
const isCallPush = (data: any) =>
  data?.type === "incoming_call" ||
  data?.type === "/call/audio-call" ||
  data?.router === "/call/audio-call";

const isCancelPush = (data: any) => data?.type === "call_cancelled";

// Cold-start notification tap already routed (module-level so a remount doesn't repeat it).
let handledLaunchNotificationId: string | null = null;

// 1. Notification behaviour
try {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as any;
      const silent = isCallPush(data) || isCancelPush(data);

      // Foreground: regular notifications are shown with our own in-app
      // top banner (src/components/InAppBanner.tsx), so the system banner
      // is suppressed to avoid showing both. They still land in the tray.
      return {
        shouldShowBanner: false,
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
  const styles = useStyles();
  const tc = useTheme().colors;
  const realInsets = useSafeAreaInsets();
  const { anyBannerVisible } = useTopBanner();

  // A top banner sits above the navigator and has already consumed the
  // status-bar area. Without this, every screen below adds that inset a
  // second time (`<SafeAreaView edges={["top"]}>`, `useSafeAreaInsets()`),
  // leaving a tall empty gap under the banner. Overriding the context here
  // fixes all of them at once — the screens themselves are each correct.
  const insetsBelowBanner = useMemo(
    () => (anyBannerVisible ? { ...realInsets, top: 0 } : realInsets),
    [anyBannerVisible, realInsets]
  );

  // Restore cached feed / families / chats / notifications / profile for the
  // active account, so a cold start offline shows content instead of empty
  // screens. Runs once; live fetches overwrite it as they arrive.
  const dispatch = useDispatch<AppDispatch>();
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    (async () => {
      try {
        await hydrateStore(dispatch);
        // Entries from an older cache version can never be read again.
        await purgeStaleVersions();
      } catch {
        // A cold start must never fail because of the cache.
      }
    })();
  }, [dispatch]);

  const { colors } = useTheme();
  const router = useRouter();
  const { appUpdateInfo } = useSelector((state: RootState) => state.user);
  const signedInUserId = useSelector(
    (state: RootState) => state.user.user?._id,
  );

  const { handleIncomingCall, handleRemoteEnded, handleCancelPush, acceptAndOpenCall, callInfo } =
    useCall();

  const callApiRef = useRef({
    handleIncomingCall,
    handleRemoteEnded,
    handleCancelPush,
    acceptAndOpenCall,
  });
  callApiRef.current = {
    handleIncomingCall,
    handleRemoteEnded,
    handleCancelPush,
    acceptAndOpenCall,
  };

  const [isAppReady, setIsAppReady] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  const notificationListener = useRef<Notifications.EventSubscription | null>(
    null,
  );
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  const isAppInFocusRef = useRef(true);
  const shownCallsRef = useRef<Set<string>>(new Set());

  const [loaded, error] = useFonts({
    // The website is Bricolage throughout; phones keep DM Sans for body text.
    DMSansRegular: Platform.OS === "web" ? BricolageGrotesque_400Regular : DMSans_400Regular,
    DMSansMedium: Platform.OS === "web" ? BricolageGrotesque_500Medium : DMSans_500Medium,
    DMSansBold: Platform.OS === "web" ? BricolageGrotesque_700Bold : DMSans_700Bold,
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
  });

  // 2. Fire Check App Updates immediately when app loads alongside font/splash routines
  useEffect(() => {
    let isMounted = true;

    async function prepareAndCheckUpdates() {
      try {
        if (Platform.OS === "web") return; // reloading the page is the update
        // Version comes from app.json (via the native build) — see src/utils/appVersion.ts.
        const { versionMajor, versionName, buildNumber } = getAppVersion();
        if (versionMajor !== null) {
          await dispatch(
            checkAppUpdate({
              platform: Platform.OS, // "android" or "ios"
              currentVersion: versionMajor,
              versionName,
              buildNumber: buildNumber ?? undefined,
            }),
          );
        }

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
      const { versionMajor } = getAppVersion();
      const latestVersionNum = Number(appUpdateInfo.latestVersion) || 0;

      if (
        appUpdateInfo.hasUpdate ||
        (versionMajor !== null && latestVersionNum > versionMajor)
      ) {
        setShowUpdateModal(true);
      }
    }
  }, [appUpdateInfo]);

  // Install attribution: once per install, ask the server whether this
  // phone just came from a referral link on the website.
  useEffect(() => {
    resolveDeferredReferral();
  }, []);

  // Once someone is signed in: apply a remembered referral code, then open
  // the link they tapped before signing in (app/open.tsx saved it).
  useEffect(() => {
    if (!signedInUserId) return;
    claimPendingReferral().catch(() => {});
    consumePendingLink().then((to) => {
      if (to) router.push({ pathname: "/open", params: { to } } as any);
    });
  }, [signedInUserId]);

  // iOS VoIP push token: registered with PushKit AND sent to the server
  // (it used to be registered and then never sent anywhere, so the server
  // had nothing to ring a closed iPhone with). src/services/systemCall.ts
  useEffect(() => {
    if (!signedInUserId) {
      resetVoipTokenCache();
      return;
    }
    return syncVoipToken();
  }, [signedInUserId]);

  // Android notification channels (every channel id the server sends on —
  // see src/services/pushSetup.ts).
  useEffect(() => {
    ensureAndroidChannels();
  }, []);

  // Keep this device's push token registered on every launch / resume while
  // signed in (previously only sent at login, so reinstalls and rotated
  // tokens silently stopped receiving pushes).
  useEffect(() => {
    if (!signedInUserId) return;
    registerPushTokenWithServer();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") registerPushTokenWithServer();
    });
    return () => sub.remove();
  }, [signedInUserId]);

  // Handle Cold Start and Background-to-Active Call Accept & Incoming Call sync
  useEffect(() => {
    const check = () => {
      const data = consumePendingAccept();
      if (!data?.roomId || isStaleCall(data)) return;
      isAppInFocusRef.current = true;
      if (callInfo?.roomId !== data.roomId) {
        shownCallsRef.current.delete(data.roomId);
        callApiRef.current.handleIncomingCall(
          data as unknown as IncomingCallPayload,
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
        d as unknown as IncomingCallPayload,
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
    // Family notifications → family chat focused on the item; 1-1 chat
    // messages → that conversation; anything else → its `router` path.
    const openFromNotificationData = (data: any) => {
      if (!data) return;
      if (data?.type === "chat_message" || data?.router === "/messages/chat") {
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
            isOnline: "true",
          },
        });
        return;
      }
      const href = hrefForNotification(data);
      if (href) router.push(href as any);
    };

    try {
      notificationListener.current =
        Notifications.addNotificationReceivedListener((notification) => {
          const data = notification.request.content.data as any;

          if (isCancelPush(data) && data?.roomId) {
            callApiRef.current.handleCancelPush(String(data.roomId));
            return;
          }

          if (isCallPush(data) && data?.roomId && !isStaleCall(data)) {
            callApiRef.current.handleIncomingCall(data);
            return;
          }
          if (isCallPush(data) || data?.type === "group_call_incoming") return;

          // Everything else: in-app top banner.
          const content = notification.request.content;
          if (!content.title && !content.body) return;
          DeviceEventEmitter.emit(IN_APP_BANNER_EVENT, {
            title: content.title || "Kokohor",
            body: content.body || "",
            key: String(
              data?.relatedId ||
                data?.messageUuid ||
                notification.request.identifier,
            ),
            onPress: () => openFromNotificationData(data),
          });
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

          openFromNotificationData(data);
        });

      // App was launched (cold start) by tapping a notification.
      Notifications.getLastNotificationResponseAsync()
        .then((last) => {
          const id = last?.notification?.request?.identifier;
          if (!last || !id || handledLaunchNotificationId === id) return;
          handledLaunchNotificationId = id;
          const data = last.notification.request.content.data as any;
          if (isCallPush(data) || isCancelPush(data)) return;
          setTimeout(() => openFromNotificationData(data), 600);
        })
        .catch(() => {});
    } catch (err) {
      console.warn("Notification listener error:", err);
    }

    const stopWebListener = onWebNotificationOpened((data) => {
      if (isCallPush(data)) {
        if (data?.roomId && !isStaleCall(data)) callApiRef.current.handleIncomingCall(data);
        return;
      }
      if (!isCancelPush(data)) openFromNotificationData(data);
    });

    return () => {
      stopWebListener();
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [router]);

  if (!isAppReady && !loaded && !error) return null;

  return (
    <View
      style={[styles.rootContainer, { backgroundColor: colors.background }]}
    >
      {/* App-wide announcement banner. Sits above the navigator (rather than
          overlaying it) so it pushes screens down instead of covering their
          headers; it renders nothing when there's no active announcement. */}
      <AnnouncementBanner />
      {/* Shown only while a parent is inspecting a child's account. */}
      <ViewOnlyBanner />
      {/* Offline / catching-up bar. Also reports into TopBannerProvider, so
          the inset override below accounts for it like the other two. */}
      <OfflineBanner />
      {/* Quiet hours / daily limit lock for accounts a parent manages. */}
      <ChildGuard />

      {/* Android: keep every screen above the navigation bar. */}
      <SafeAreaInsetsContext.Provider value={insetsBelowBanner}>
      <NavBarSafeArea backgroundColor={colors.background}>
      <DesktopFrame>
      <Stack
        screenOptions={{
          headerShown: false,
          // Native push/pop transitions with swipe-back; the themed
          // contentStyle stops a white flash between screens in dark themes.
          animation: Platform.OS === "ios" ? "default" : "slide_from_right",
          animationDuration: 260,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          contentStyle: { backgroundColor: colors.background },
          freezeOnBlur: true,
        }}
      >
        {/* Entry / auth / tab roots fade instead of sliding. */}
        <Stack.Screen name="index" options={{ animation: "fade" }} />
        <Stack.Screen
          name="(auth)"
          options={{ animation: "fade", gestureEnabled: false }}
        />
        <Stack.Screen
          name="(tabs)"
          options={{ animation: "fade", gestureEnabled: false }}
        />
        {/* Calls open like a modal sheet. */}
        <Stack.Screen
          name="call/audio-call"
          options={{ animation: "slide_from_bottom", gestureEnabled: false }}
        />
        <Stack.Screen
          name="(routers)/family/group-call"
          options={{ animation: "slide_from_bottom", gestureEnabled: false }}
        />
      </Stack>
      </DesktopFrame>
      </NavBarSafeArea>
      </SafeAreaInsetsContext.Provider>
      <StatusBar
        style={colors.statusBarStyle}
        backgroundColor={colors.background}
        translucent={true}
      />
      <CallBanner />
      {/* Full-screen incoming ring (takes over from the banner so a call
          never reads as a push-notification banner). */}
      <IncomingCallScreen />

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
        <View
          style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.bottomModalContainer,
              { backgroundColor: colors.modalBackground },
            ]}
          >
            <View
              style={[
                styles.modalIndicator,
                { backgroundColor: colors.border },
              ]}
            />

            <Ionicons
              name="rocket-outline"
              size={48}
              color={colors.text}
              style={{ marginBottom: 16, marginTop: 12 }}
            />
            <View style={styles.modalTitleRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {appUpdateInfo?.title || "New Version Available!"}
              </Text>
            </View>

            <Text
              style={[styles.modalDescription, { color: colors.textMuted }]}
            >
              {appUpdateInfo?.description ||
                "A newer, improved version of Kokohor is available. Please update your app to continue."}
            </Text>

            <TouchableOpacity
              style={[styles.updateButton, { backgroundColor: colors.primary }]}
              onPress={() => {
                if (appUpdateInfo?.updateUrl) {
                  Linking.openURL(appUpdateInfo.updateUrl);
                }
              }}
            >
              <Ionicons
                name="cloud-download-outline"
                size={20}
                color={colors.primaryText}
                style={{ marginRight: 8 }}
              />
              <Text
                style={[styles.updateButtonText, { color: colors.primaryText }]}
              >
                Update Now
              </Text>
            </TouchableOpacity>

            {!appUpdateInfo?.forceUpdate && (
              <TouchableOpacity
                style={styles.laterButton}
                onPress={() => setShowUpdateModal(false)}
              >
                <Text
                  style={[styles.laterButtonText, { color: colors.textMuted }]}
                >
                  Later
                </Text>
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
      <ThemeProvider>
        <SafeAreaProvider>
          <NetworkProvider>
          <SocketProvider>
            <OutboxProvider>
            <NotesSyncBridge />
            <FeatureFlagsProvider>
            <CallAvailabilityProvider>
            <CallProvider>
              <GroupCallProvider>
                <SpinnerProvider>
                  <InAppBannerProvider>
                    <VoicePlayerProvider>
                      <DialogProvider>
                        <TopBannerProvider>
                          <RootLayoutNav />
                        </TopBannerProvider>
                      </DialogProvider>
                    </VoicePlayerProvider>
                  </InAppBannerProvider>
                </SpinnerProvider>
              </GroupCallProvider>
            </CallProvider>
            </CallAvailabilityProvider>
            </FeatureFlagsProvider>
            </OutboxProvider>
          </SocketProvider>
        </NetworkProvider>
        </SafeAreaProvider>
      </ThemeProvider>
    </Provider>
  );
}

const useStyles = makeThemedStyles((c) => {
  return {
    rootContainer: {
      flex: 1,
      position: "relative",
    },
    modalOverlay: {
      flex: 1,
      justifyContent: "flex-end",
    },
    bottomModalContainer: {
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 24,
      paddingTop: 12,
      paddingBottom: 40,
      alignItems: "center",
    },
    modalIndicator: {
      width: 40,
      height: 4,
      borderRadius: 2,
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
      textAlign: "center",
    },
    modalDescription: {
      fontFamily: "DMSansRegular",
      fontSize: 15,
      textAlign: "center",
      lineHeight: 22,
      marginBottom: 24,
    },
    updateButton: {
      width: "100%",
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
    },
    laterButton: {
      width: "100%",
      paddingVertical: 12,
      alignItems: "center",
    },
    laterButtonText: {
      fontFamily: "DMSansMedium",
      fontSize: 15,
    },
  };
});
