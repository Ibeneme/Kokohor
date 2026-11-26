import { Tabs, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useState, useMemo } from "react";
import {
  StyleSheet,
  View,
  Platform,
  Modal,
  TouchableOpacity,
} from "react-native";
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
import { AppText } from "@/src/ui/AppText";
import { fetchNotifications } from "@/src/redux/slices/notificationSlice";
import { Conversation } from "./inbox";
import { useSocket } from "@/src/contexts/SocketProvider";
import { getFamilies } from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useFamilyActivityTracker } from "@/src/hooks/useFamilyActivityTracker";
import { isFamilyBlocked } from "@/src/redux/slices/moderationSlice";

import { makeThemedStyles, makeThemedPalette, withAlpha } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
// ---- THEME ----
// The floating pill follows the active theme's tab-bar tokens.
const buildPalette = (c: ThemeColors) => ({
  BAR_BG: c.tabBarBackground,
  BAR_BORDER: c.border,
  ACCENT: c.primary,
  ACCENT_SOFT: withAlpha(c.primary, 0.16),
  INACTIVE_ICON: c.tabBarIconInactive,
  ACTIVE_ICON: c.primary,
  INACTIVE_LABEL: c.tabBarIconInactive,
  ACTIVE_LABEL: c.tabBarIconActive,
  BADGE_RED: c.danger,
});
const usePalette = makeThemedPalette(buildPalette);

export default function TabLayout() {
  const { BADGE_RED } = usePalette();
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const { socket } = useSocket();
  const { user } = useSelector((state: RootState) => state.user);
  const { colors } = useTheme();

  // Local loading state for the retry button
  const [isRetrying, setIsRetrying] = useState(false);

  // Check if status is suspended
  const isSuspended = user?.status === "suspended";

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
    }, [dispatch])
  );

  const { unreadCount: notificationUnreadCount } = useSelector(
    (state: RootState) => state.notifications
  );

  // Family chat unread counts (Families tab badge).
  useFamilyActivityTracker();
  const unreadByFamily = useSelector((state: RootState) => state.feed.unreadByFamily);
  const moderation = useSelector((state: RootState) => state.moderation);
  const familyList = useSelector((state: RootState) => state.family.families);
  const familiesUnread = useMemo(
    () =>
      familyList.reduce(
        (sum, f) => sum + (isFamilyBlocked(moderation, f._id) ? 0 : unreadByFamily[f._id] || 0),
        0
      ),
    [familyList, unreadByFamily, moderation]
  );

  const [conversations, setConversations] = useState<Conversation[]>([]);

  const totalUnreadMessages = useMemo(() => {
    return conversations.reduce(
      (total, conv) => total + (conv.unreadCount || 0),
      0
    );
  }, [conversations]);

  // ─── Same unread logic as InboxScreen ───
  useEffect(() => {
    if (!socket || !user?._id) return;

    const fetchConversations = () => {
      socket.emit("get_conversations", { userId: user._id });
    };

    // Initial fetch
    fetchConversations();

    // Full list from server
    const onConversationsList = (data: Conversation[]) => {
      setConversations(data);
    };

    // Real-time single conversation update (identical rule to InboxScreen)
    const handleLatestMsg = (updatedConv: any) => {
      setConversations((prev) => {
        const existingIndex = prev.findIndex(
          (c) => c._id === updatedConv.roomUuid
        );
        const updatedList = [...prev];
        const isMeSender = updatedConv.senderId === user._id;

        const chatPartnerName = isMeSender
          ? "Family Member"
          : updatedConv.senderName;
        const chatPartnerId = isMeSender
          ? updatedConv.receiverId
          : updatedConv.senderId;

        // Preserve existing isOnline if the event doesn't provide it
        const existingIsOnline =
          existingIndex !== -1 ? prev[existingIndex].isOnline : false;

        const formattedConv: Conversation = {
          _id: updatedConv.roomUuid,
          lastMessage: updatedConv.lastMessage || updatedConv.message,
          timestamp: updatedConv.timestamp,
          senderName: chatPartnerName,
          senderId: chatPartnerId,
          receiverId: user._id,
          // ★ core unread rule (same as InboxScreen)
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

    // Light polling so badge recovers if a socket event was missed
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
        tabBar={(props) =>
          isSuspended ? null : (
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
          // Cross-fade between tabs instead of an instant swap.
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
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.bottomSheet, { backgroundColor: colors.modalBackground }]}>
            <View style={[styles.indicator, { backgroundColor: colors.border }]} />
            <View style={styles.content}>
              <View style={styles.iconCircle}>
                <AlertOctagon color={BADGE_RED} size={40} />
              </View>
              <AppText type="bold" style={[styles.modalTitle, { color: colors.text }]}>
                Account Suspended
              </AppText>
              <AppText style={[styles.modalMessage, { color: colors.textMuted }]}>
                Your account has been suspended for violating our community
                guidelines. Please contact support if you believe this is an
                error.
              </AppText>
              <TouchableOpacity
                style={[styles.retryButton, isRetrying && { opacity: 0.7 }]}
                onPress={onRetry}
                disabled={isRetrying}
              >
                <RefreshCcw
                  color="#FFF"
                  size={20}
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
  descriptors,
  navigation,
  unreadMessages,
  notificationCount,
  familiesUnread,
}: any) => {
  const { INACTIVE_ICON, ACTIVE_ICON, INACTIVE_LABEL, ACTIVE_LABEL } = usePalette();
  const styles = useStyles();

  return (
    <View style={styles.tabContainer}>
      <View style={styles.tabBarPill}>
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

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              activeOpacity={0.75}
              style={styles.tabSlot}
            >
              <View
                style={[styles.iconChip, isFocused && styles.activeIconChip]}
              >
                <View style={styles.iconWrapper}>
                  {route.name === "home" && (
                    <Home
                      color={isFocused ? ACTIVE_ICON : INACTIVE_ICON}
                      size={19}
                      strokeWidth={isFocused ? 2.4 : 2}
                    />
                  )}
                  {route.name === "families" && (
                    <Users
                      color={isFocused ? ACTIVE_ICON : INACTIVE_ICON}
                      size={19}
                      strokeWidth={isFocused ? 2.4 : 2}
                    />
                  )}
                  {route.name === "inbox" && (
                    <MessageCircle
                      color={isFocused ? ACTIVE_ICON : INACTIVE_ICON}
                      size={19}
                      strokeWidth={isFocused ? 2.4 : 2}
                    />
                  )}
                  {route.name === "notifications" && (
                    <Bell
                      color={isFocused ? ACTIVE_ICON : INACTIVE_ICON}
                      size={19}
                      strokeWidth={isFocused ? 2.4 : 2}
                    />
                  )}
                  {route.name === "profile" && (
                    <User
                      color={isFocused ? ACTIVE_ICON : INACTIVE_ICON}
                      size={19}
                      strokeWidth={isFocused ? 2.4 : 2}
                    />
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

              <View
                style={[styles.activeDot, { opacity: isFocused ? 1 : 0 }]}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { BAR_BG, BAR_BORDER, ACCENT, ACCENT_SOFT, BADGE_RED } = buildPalette(c);
  return {
  tabContainer: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 48 : 96,
    left: 16,
    right: 16,
    alignItems: "center",
  },
  tabBarPill: {
    backgroundColor: BAR_BG,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BAR_BORDER,
    minHeight: 68,
    borderRadius: 28,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 8,
    width: "100%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 8,
  },
  // Every tab gets an equal slice of the bar so alignment stays consistent
  // no matter which tab is focused.
  tabSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 4,
  },
  iconChip: {
    width: 38,
    height: 38,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  activeIconChip: {
    backgroundColor: ACCENT_SOFT,
  },
  iconWrapper: {
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  tabLabel: {
    fontSize: 10.5,
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: ACCENT,
    marginTop: 1,
  },
  badgeContainer: {
    position: "absolute",
    top: -5,
    right: -9,
    backgroundColor: BADGE_RED,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: BAR_BG,
    paddingHorizontal: 2,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 7,
    textAlign: "center",
    lineHeight: 9,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  bottomSheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === "ios" ? 44 : 34,
    paddingTop: 12,
  },
  indicator: {
    width: 36,
    height: 5,
    backgroundColor: c.skeleton,
    borderRadius: 3,
    alignSelf: "center",
    marginBottom: 24,
  },
  content: {
    alignItems: "center",
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: c.dangerSoft,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 22,
    color: c.text,
    marginBottom: 10,
  },
  modalMessage: {
    fontSize: 16,
    color: c.textSecondary,
    textAlign: "center",
    lineHeight: 24,
    marginBottom: 32,
  },
  retryButton: {
    flexDirection: "row",
    backgroundColor: "#0F172A",
    width: "100%",
    height: 58,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  retryText: {
    color: "#FFF",
    fontSize: 16,
  },
};
});
