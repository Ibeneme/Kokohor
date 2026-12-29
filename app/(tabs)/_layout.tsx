import { Tabs, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useState, useMemo } from "react";
import { StyleSheet, View, Platform, TouchableOpacity } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { Modal } from "@/src/ui/AppModal";
import {
  Home,
  MessageCircle,
  Bell,
  User,
  AlertOctagon,
  RefreshCcw,
  Users,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { captureCurrentAccount } from "@/src/services/accountSwitch";
import { getAuthToken } from "@/src/redux/services/secureStore";
import { AppText } from "@/src/ui/AppText";
import { fetchNotifications } from "@/src/redux/slices/notificationSlice";
import { Conversation } from "./inbox";
import { useSocket } from "@/src/contexts/SocketProvider";
import { getFamilies } from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { useIsDesktop } from "@/src/components/DesktopFrame";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useFamilyActivityTracker } from "@/src/hooks/useFamilyActivityTracker";
import { isFamilyBlocked } from "@/src/redux/slices/moderationSlice";

import {
  makeThemedStyles,
  makeThemedPalette,
  withAlpha,
} from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";

const buildPalette = (c: ThemeColors) => ({
  BAR_BG: c.tabBarBackground,
  BAR_BORDER: c.border,
  ACCENT: c.primary,
  ACCENT_SOFT: withAlpha(c.primary, 0.14),
  INACTIVE_ICON: c.tabBarIconInactive,
  ACTIVE_ICON: c.primary,
  INACTIVE_LABEL: c.tabBarIconInactive,
  ACTIVE_LABEL: c.text,
  BADGE_RED: c.danger,
});
const usePalette = makeThemedPalette(buildPalette);

/**
 * The tab bar already covers the home-indicator area. Phones work that out by
 * themselves; browsers don't, and left an empty band above the bar.
 */
function AboveTabBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  if (Platform.OS !== "web") return <>{children}</>;
  return (
    <SafeAreaInsetsContext.Provider value={{ ...insets, bottom: 0 }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}

export default function TabLayout() {
  const { BADGE_RED } = usePalette();
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const { socket } = useSocket();
  const { user } = useSelector((state: RootState) => state.user);
  const { colors } = useTheme();

  const [isRetrying, setIsRetrying] = useState(false);
  const isSuspended = user?.status === "suspended";
  const isDesktop = useIsDesktop(); // the side navigation replaces the bar

  const onRetry = async () => {
    setIsRetrying(true);
    try {
      await dispatch(fetchUserProfile()).unwrap();
    } catch (error) {
      console.error("Retry failed:", error);
    } finally {
      setIsRetrying(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      dispatch(getFamilies());
      dispatch(fetchUserProfile());
    }, [dispatch]),
  );

  // Record (or refresh) the signed-in account in the multi-account switcher.
  // Done here rather than in the sign-in screen so it also covers app
  // restarts and account switches, and so the stored name/picture/badge stay
  // in step with the server.
  useEffect(() => {
    if (!user?._id) return;
    getAuthToken().then((token) => {
      if (token) captureCurrentAccount(user, token).catch(() => {});
    });
  }, [
    user?._id,
    user?.profilePicture,
    user?.verificationStatus,
    user?.verificationBadgeVisible,
  ]);

  const { unreadCount: notificationUnreadCount } = useSelector(
    (state: RootState) => state.notifications,
  );

  useFamilyActivityTracker();
  const unreadByFamily = useSelector(
    (state: RootState) => state.feed.unreadByFamily,
  );
  const moderation = useSelector((state: RootState) => state.moderation);
  const familyList = useSelector((state: RootState) => state.family.families);
  const familiesUnread = useMemo(
    () =>
      familyList.reduce(
        (sum, f) =>
          sum +
          (isFamilyBlocked(moderation, f._id) ? 0 : unreadByFamily[f._id] || 0),
        0,
      ),
    [familyList, unreadByFamily, moderation],
  );

  const [conversations, setConversations] = useState<Conversation[]>([]);

  const totalUnreadMessages = useMemo(() => {
    return conversations.reduce(
      (total, conv) => total + (conv.unreadCount || 0),
      0,
    );
  }, [conversations]);

  useEffect(() => {
    if (!socket || !user?._id) return;

    const fetchConversations = () => {
      socket.emit("get_conversations", { userId: user._id });
    };

    fetchConversations();

    const onConversationsList = (data: Conversation[]) => {
      setConversations(data);
    };

    const handleLatestMsg = (updatedConv: any) => {
      setConversations((prev) => {
        const existingIndex = prev.findIndex(
          (c) => c._id === updatedConv.roomUuid,
        );
        const updatedList = [...prev];
        const isMeSender = updatedConv.senderId === user._id;

        const chatPartnerName = isMeSender
          ? "Family Member"
          : updatedConv.senderName;
        const chatPartnerId = isMeSender
          ? updatedConv.receiverId
          : updatedConv.senderId;

        const existingIsOnline =
          existingIndex !== -1 ? prev[existingIndex].isOnline : false;

        const formattedConv: Conversation = {
          _id: updatedConv.roomUuid,
          lastMessage: updatedConv.lastMessage || updatedConv.message,
          timestamp: updatedConv.timestamp,
          senderName: chatPartnerName,
          senderId: chatPartnerId,
          receiverId: user._id,
          unreadCount: isMeSender ? 0 : updatedConv.unreadCount || 1,
          profilePicture: updatedConv.profilePicture,
          isOnline:
            typeof updatedConv.isOnline === "boolean"
              ? updatedConv.isOnline
              : existingIsOnline,
        };

        if (existingIndex !== -1) {
          updatedList.splice(existingIndex, 1);
        }
        updatedList.unshift(formattedConv);
        return updatedList;
      });
    };

    socket.on("conversations_list", onConversationsList);
    socket.on(`latest_msg_${user._id}`, handleLatestMsg);

    const intervalId = setInterval(fetchConversations, 60000);

    return () => {
      socket.off("conversations_list", onConversationsList);
      socket.off(`latest_msg_${user._id}`, handleLatestMsg);
      clearInterval(intervalId);
    };
  }, [socket, user?._id]);

  useEffect(() => {
    dispatch(fetchNotifications());
  }, [dispatch]);

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenLayout={({ children }) => <AboveTabBar>{children}</AboveTabBar>}
        tabBar={(props) =>
          isSuspended || isDesktop ? null : (
            <CustomTabBar
              {...props}
              unreadMessages={totalUnreadMessages}
              notificationCount={notificationUnreadCount}
              familiesUnread={familiesUnread}
            />
          )
        }
        screenOptions={{
          headerShown: false,
          animation: "fade",
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        <Tabs.Screen name="home" options={{ title: "Home" }} />
        <Tabs.Screen name="families" options={{ title: "Families" }} />
        <Tabs.Screen name="inbox" options={{ title: "Inbox" }} />
        <Tabs.Screen name="notifications" options={{ title: "Alerts" }} />
        <Tabs.Screen name="profile" options={{ title: "Profile" }} />
      </Tabs>

      {/* SUSPENSION MODAL OVERLAY */}
      <Modal visible={isSuspended} transparent animationType="slide">
        <View
          style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.bottomSheet,
              { backgroundColor: colors.modalBackground },
            ]}
          >
            <View
              style={[styles.indicator, { backgroundColor: colors.border }]}
            />
            <View style={styles.content}>
              <View style={styles.iconCircle}>
                <AlertOctagon color={BADGE_RED} size={34} />
              </View>
              <AppText
                type="bold"
                style={[styles.modalTitle, { color: colors.text }]}
              >
                Account Suspended
              </AppText>
              <AppText
                style={[styles.modalMessage, { color: colors.textMuted }]}
              >
                Your account has been suspended for violating our community
                guidelines. Please contact support if you believe this is an
                error.
              </AppText>
              <TouchableOpacity
                style={[styles.retryButton, isRetrying && { opacity: 0.7 }]}
                onPress={onRetry}
                disabled={isRetrying}
                activeOpacity={0.85}
              >
                <RefreshCcw
                  color={colors.primaryText}
                  size={18}
                  style={{
                    marginRight: 8,
                    transform: [{ rotate: isRetrying ? "45deg" : "0deg" }],
                  }}
                />
                <AppText type="bold" style={styles.retryText}>
                  {isRetrying ? "Checking Status..." : "Retry Connection"}
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const CustomTabBar = ({
  state,
  navigation,
  unreadMessages,
  notificationCount,
  familiesUnread,
}: any) => {
  const { INACTIVE_ICON, ACTIVE_ICON, INACTIVE_LABEL, ACTIVE_LABEL } =
    usePalette();
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  const bottomPad = Math.max(insets.bottom, Platform.OS === "ios" ? 12 : 10);

  return (
    <View style={[styles.dockBar, { paddingBottom: bottomPad }]}>
      {state.routes.map((route: any, index: number) => {
        const isFocused = state.index === index;
        const label =
          route.name === "home"
            ? "Home"
            : route.name === "families"
              ? "Families"
              : route.name === "inbox"
                ? "Inbox"
                : route.name === "notifications"
                  ? "Alerts"
                  : "Profile";

        const badgeCount =
          route.name === "inbox"
            ? unreadMessages
            : route.name === "notifications"
              ? notificationCount
              : route.name === "families"
                ? familiesUnread
                : 0;

        const onPress = () => {
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        const iconColor = isFocused ? ACTIVE_ICON : INACTIVE_ICON;
        const strokeWidth = isFocused ? 2.3 : 1.9;

        return (
          <TouchableOpacity
            key={route.key}
            onPress={onPress}
            activeOpacity={0.75}
            style={styles.tabSlot}
          >
            {/* Top active rail */}
            <View style={[styles.topRail, { opacity: isFocused ? 1 : 0 }]} />

            <View style={[styles.iconPill, isFocused && styles.iconPillActive]}>
              <View style={styles.iconWrapper}>
                {route.name === "home" && (
                  <Home color={iconColor} size={20} strokeWidth={strokeWidth} />
                )}
                {route.name === "families" && (
                  <Users
                    color={iconColor}
                    size={20}
                    strokeWidth={strokeWidth}
                  />
                )}
                {route.name === "inbox" && (
                  <MessageCircle
                    color={iconColor}
                    size={20}
                    strokeWidth={strokeWidth}
                  />
                )}
                {route.name === "notifications" && (
                  <Bell color={iconColor} size={20} strokeWidth={strokeWidth} />
                )}
                {route.name === "profile" && (
                  <User color={iconColor} size={20} strokeWidth={strokeWidth} />
                )}

                {badgeCount > 0 && (
                  <View style={styles.badgeContainer}>
                    <AppText style={styles.badgeText} type="bold">
                      {badgeCount > 9 ? "9+" : badgeCount}
                    </AppText>
                  </View>
                )}
              </View>
            </View>

            <AppText
              type={isFocused ? "bold" : "regular"}
              style={[
                styles.tabLabel,
                { color: isFocused ? ACTIVE_LABEL : INACTIVE_LABEL },
              ]}
              numberOfLines={1}
            >
              {label}
            </AppText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { BAR_BG, BAR_BORDER, ACCENT, ACCENT_SOFT, BADGE_RED } =
    buildPalette(c);
  return {
    dockBar: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: BAR_BG,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: BAR_BORDER,
      paddingTop: 6,
      paddingHorizontal: 8,
    },
    tabSlot: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
      paddingTop: 2,
    },
    topRail: {
      position: "absolute",
      top: -6,
      width: 24,
      height: 2.5,
      borderBottomLeftRadius: 2,
      borderBottomRightRadius: 2,
      backgroundColor: ACCENT,
    },
    iconPill: {
      width: 44,
      height: 30,
      borderRadius: 15,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 3,
    },
    iconPillActive: {
      backgroundColor: ACCENT_SOFT,
    },
    iconWrapper: {
      position: "relative",
      justifyContent: "center",
      alignItems: "center",
    },
    tabLabel: {
      fontSize: 10.5,
      letterSpacing: 0.1,
    },
    badgeContainer: {
      position: "absolute",
      top: -5,
      right: -9,
      backgroundColor: BADGE_RED,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      justifyContent: "center",
      alignItems: "center",
      borderWidth: 1.5,
      borderColor: BAR_BG,
      paddingHorizontal: 3,
    },
    badgeText: {
      color: "#FFFFFF",
      fontSize: 8.5,
      textAlign: "center",
      lineHeight: 10,
    },

    // Suspension Modal (flat, zero shadow)
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "flex-end",
    },
    bottomSheet: {
      backgroundColor: c.modalBackground,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 24,
      paddingBottom: Platform.OS === "ios" ? 40 : 28,
      paddingTop: 12,
    },
    indicator: {
      width: 36,
      height: 4,
      borderRadius: 2,
      alignSelf: "center",
      marginBottom: 22,
    },
    content: {
      alignItems: "center",
    },
    iconCircle: {
      width: 64,
      height: 64,
      borderRadius: 20,
      backgroundColor: c.dangerSoft,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 16,
    },
    modalTitle: {
      fontSize: 20,
      color: c.text,
      marginBottom: 8,
    },
    modalMessage: {
      fontSize: 14.5,
      color: c.textSecondary,
      textAlign: "center",
      lineHeight: 21,
      marginBottom: 26,
    },
    retryButton: {
      flexDirection: "row",
      backgroundColor: c.primary,
      width: "100%",
      height: 52,
      borderRadius: 14,
      justifyContent: "center",
      alignItems: "center",
    },
    retryText: {
      color: c.primaryText,
      fontSize: 15,
    },
  };
});
