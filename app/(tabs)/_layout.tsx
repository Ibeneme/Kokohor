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
    <View className="flex-1">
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
          className="flex-1 bg-overlay justify-end"
        >
          <View
            className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] border-t border-border px-6 pb-7 ios:pb-10 pt-3"
          >
            <View
              className="w-9 h-1 rounded-[2px] self-center mb-5.5 bg-border"
            />
            <View className="items-center">
              <View className="w-16 h-16 rounded-[20px] bg-danger-soft justify-center items-center mb-4">
                <AlertOctagon color={BADGE_RED} size={34} />
              </View>
              <AppText
                type="bold"
                className="text-[20px] text-text mb-2"
              >
                Account Suspended
              </AppText>
              <AppText
                className="text-[14.5px] text-text-muted text-center leading-[21px] mb-6.5"
              >
                Your account has been suspended for violating our community
                guidelines. Please contact support if you believe this is an
                error.
              </AppText>
              <TouchableOpacity
                className={`flex-row bg-primary w-full h-13 rounded-[14px] justify-center items-center ${isRetrying ? "opacity-70" : ""}`}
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
                <AppText type="bold" className="text-primary-text text-[15px]">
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
  const { INACTIVE_ICON, ACTIVE_ICON } =
    usePalette();
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  const bottomPad = Math.max(insets.bottom, Platform.OS === "ios" ? 12 : 10);

  return (
    <View className="flex-row items-center bg-tab-bar-background border-t-border pt-1.5 px-2" style={[styles.dockBar, { paddingBottom: bottomPad }]}>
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
            className="flex-1 items-center justify-center relative pt-0.5"
          >
            {/* Top active rail */}
            <View className={`absolute -top-1.5 w-6 h-[2.5px] rounded-bl-[2px] rounded-br-[2px] bg-primary ${isFocused ? "opacity-100" : "opacity-0"}`} />

            <View className="w-11 h-7.5 rounded-[15px] justify-center items-center mb-[3px]" style={[isFocused && styles.iconPillActive]}>
              <View className="relative justify-center items-center">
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
                  <View className="absolute -top-[5px] -right-[9px] bg-danger min-w-4 h-4 rounded-[8px] justify-center items-center border-[1.5px] border-tab-bar-background px-[3px]">
                    <AppText className="text-white text-[8.5px] text-center leading-[10px]" type="bold">
                      {badgeCount > 9 ? "9+" : badgeCount}
                    </AppText>
                  </View>
                )}
              </View>
            </View>

            <AppText
              type={isFocused ? "bold" : "regular"}
              className={`text-[10.5px] tracking-[0.1px] ${isFocused ? "text-text" : "text-tab-bar-icon-inactive"}`}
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
    dockBar: { borderTopWidth: StyleSheet.hairlineWidth },
    iconPillActive: {
      backgroundColor: ACCENT_SOFT,
    },

  };
});
