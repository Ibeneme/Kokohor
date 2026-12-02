import React, {
  useEffect,
  useCallback,
  useState,
  useMemo,
  useRef,
} from "react";
import {
  View,
  SectionList,
  TouchableOpacity,
  RefreshControl,
  Animated,
  ScrollView,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  Bell,
  CheckCheck,
  Lightbulb,
  ClipboardList,
  BarChart3,
  Newspaper,
  Heart,
  Search,
  X,
  PhoneMissed,
  ChevronRight,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import {
  fetchNotifications,
  markAsRead,
  markAllAsRead,
} from "@/src/redux/slices/notificationSlice";
import { formatDistanceToNow, isToday, isYesterday } from "date-fns";
import { hrefForNotification } from "@/src/utils/notificationRouting";

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";

type FilterTab = "all" | "unread" | "funds" | "activity";

const buildPalette = (c: ThemeColors) => ({
  COLORS: {
    primary: c.primary,
    primaryMuted: c.primarySoft,
    black: c.text,
    background: c.background,
    surface: c.card,
    surfaceAlt: c.surfaceAlt,
    border: c.border,
    textGrey: c.textMuted,
    muted: c.placeholder,
    danger: c.danger,
    dangerBg: c.dangerSoft,
    success: c.success,
    successBg: c.successSoft,
    unreadBg: c.primarySoft,
    blueBg: c.accentSoft,
    blueIcon: c.accent,
    orangeBg: c.warningSoft,
    orangeIcon: c.warning,
    purpleBg: "#F5F3FF",
    purpleIcon: "#8B5CF6",
    greenBg: c.successSoft,
    greenIcon: c.success,
    yellowBg: c.primarySoft,
    yellowIcon: c.primary,
  },
});
const usePalette = makeThemedPalette(buildPalette);

const getTypeLabel = (type: string) => {
  const labels: Record<string, string> = {
    NEW_SUGGESTION: "Suggestion",
    NEW_TASK: "Task",
    NEW_DONATION: "Fundraiser",
    DONATION_CREATED: "Fundraiser",
    DONATION_UPDATED: "Fund Update",
    DONATION_DELETED: "Fund Closed",
    MEMBER_JOINED: "New Member",
    FAMILY_INVITE: "Invite",
    POLL_CREATED: "Poll",
    REPORT_SUBMITTED: "Report",
    NEWS_UPDATE: "News",
    FAMILY_JOIN_REQUEST: "Join Request",
    GROUP_CALL_MISSED: "Missed Call",
    SAFETY_NET_RELEASED: "Safety Net",
  };
  return labels[type] || "Update";
};

const getNotificationConfig = (
  type: string,
  COLORS: ReturnType<typeof buildPalette>["COLORS"],
) => {
  const iconProps = { size: 17, strokeWidth: 2.2 };
  switch (type) {
    case "DONATION_CREATED":
    case "NEW_DONATION":
    case "DONATION_UPDATED":
    case "DONATION_DELETED":
      return {
        icon: <Heart {...iconProps} color={COLORS.danger} />,
        bg: COLORS.dangerBg,
        accent: COLORS.danger,
      };
    case "NEW_SUGGESTION":
      return {
        icon: <Lightbulb {...iconProps} color={COLORS.yellowIcon} />,
        bg: COLORS.yellowBg,
        accent: COLORS.yellowIcon,
      };
    case "NEW_TASK":
      return {
        icon: <ClipboardList {...iconProps} color={COLORS.blueIcon} />,
        bg: COLORS.blueBg,
        accent: COLORS.blueIcon,
      };
    case "POLL_CREATED":
      return {
        icon: <BarChart3 {...iconProps} color={COLORS.purpleIcon} />,
        bg: COLORS.purpleBg,
        accent: COLORS.purpleIcon,
      };
    case "GROUP_CALL_MISSED":
      return {
        icon: <PhoneMissed {...iconProps} color={COLORS.danger} />,
        bg: COLORS.dangerBg,
        accent: COLORS.danger,
      };
    case "NEWS_UPDATE":
      return {
        icon: <Newspaper {...iconProps} color={COLORS.greenIcon} />,
        bg: COLORS.greenBg,
        accent: COLORS.greenIcon,
      };
    default:
      return {
        icon: <Bell {...iconProps} color={COLORS.blueIcon} />,
        bg: COLORS.blueBg,
        accent: COLORS.blueIcon,
      };
  }
};

// ─────────────────────────────────────────────
// Shimmer components
// ─────────────────────────────────────────────
const ShimmerBlock = ({
  width,
  height,
  style,
}: {
  width: number | string;
  height: number;
  style?: any;
}) => {
  const { COLORS } = usePalette();
  const anim = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 0.9,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0.35,
          duration: 650,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          backgroundColor: COLORS.border,
          borderRadius: 6,
          opacity: anim,
        },
        style,
      ]}
    />
  );
};

const ShimmerList = () => {
  const styles = useStyles();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
      <ShimmerBlock width={64} height={11} style={{ marginBottom: 10 }} />
      <View style={styles.sectionGroup}>
        {[1, 2, 3, 4, 5].map((i, idx, arr) => (
          <View
            key={i}
            style={[
              styles.row,
              idx === arr.length - 1 && { borderBottomWidth: 0 },
            ]}
          >
            <ShimmerBlock
              width={38}
              height={38}
              style={{ borderRadius: 19, marginRight: 12 }}
            />
            <View style={{ flex: 1 }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <ShimmerBlock width="62%" height={14} />
                <ShimmerBlock width={44} height={11} />
              </View>
              <ShimmerBlock
                width="90%"
                height={12}
                style={{ marginBottom: 6 }}
              />
              <ShimmerBlock
                width={58}
                height={16}
                style={{ borderRadius: 8 }}
              />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

// ─────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────
const NotificationsPage = () => {
  const { COLORS } = usePalette();
  const styles = useStyles();

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [refreshing, setRefreshing] = useState(false);

  const { notifications, loading, unreadCount } = useSelector(
    (state: RootState) => state.notifications,
  );

  useEffect(() => {
    dispatch(fetchNotifications());
  }, [dispatch]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await dispatch(fetchNotifications());
    setRefreshing(false);
  }, [dispatch]);

  const filteredNotifications = useMemo(() => {
    let list = notifications || [];

    if (activeTab === "unread") {
      list = list.filter((n: any) => !n.isRead);
    } else if (activeTab === "funds") {
      list = list.filter((n: any) =>
        [
          "NEW_DONATION",
          "DONATION_CREATED",
          "DONATION_UPDATED",
          "DONATION_DELETED",
          "SAFETY_NET_RELEASED",
        ].includes(n.type),
      );
    } else if (activeTab === "activity") {
      list = list.filter((n: any) =>
        [
          "NEW_TASK",
          "POLL_CREATED",
          "NEW_SUGGESTION",
          "NEWS_UPDATE",
          "GROUP_CALL_MISSED",
        ].includes(n.type),
      );
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (n: any) =>
          n.title?.toLowerCase().includes(q) ||
          n.message?.toLowerCase().includes(q) ||
          getTypeLabel(n.type).toLowerCase().includes(q),
      );
    }

    return list;
  }, [notifications, searchQuery, activeTab]);

  // Group into Today / Yesterday / Earlier
  const sections = useMemo(() => {
    const today: any[] = [];
    const yesterday: any[] = [];
    const earlier: any[] = [];

    filteredNotifications.forEach((item: any) => {
      const d = item.createdAt ? new Date(item.createdAt) : null;
      if (d && isToday(d)) today.push(item);
      else if (d && isYesterday(d)) yesterday.push(item);
      else earlier.push(item);
    });

    const out: { title: string; data: any[] }[] = [];
    if (today.length) out.push({ title: "Today", data: today });
    if (yesterday.length) out.push({ title: "Yesterday", data: yesterday });
    if (earlier.length) out.push({ title: "Earlier", data: earlier });
    return out;
  }, [filteredNotifications]);

  const handleNotificationPress = (notification: any) => {
    if (!notification.isRead) dispatch(markAsRead(notification._id));
    const href = hrefForNotification(notification);
    if (href) router.push(href as any);
  };

  const tabs: { key: FilterTab; label: string; count?: number }[] = [
    { key: "all", label: "All" },
    { key: "unread", label: "Unread", count: unreadCount },
    { key: "funds", label: "Funds" },
    { key: "activity", label: "Activity" },
  ];

  const renderItem = ({
    item,
    index,
    section,
  }: {
    item: any;
    index: number;
    section: { title: string; data: any[] };
  }) => {
    const config = getNotificationConfig(item.type, COLORS);
    const isFirst = index === 0;
    const isLast = index === section.data.length - 1;
    const unread = !item.isRead;

    return (
      <TouchableOpacity
        activeOpacity={0.72}
        onPress={() => handleNotificationPress(item)}
        style={[
          styles.row,
          unread && styles.rowUnread,
          isFirst && styles.rowFirst,
          isLast && styles.rowLast,
        ]}
      >
        {/* Left unread indicator bar */}
        {unread && <View style={styles.unreadBar} />}

        {/* Circular icon badge */}
        <View style={[styles.iconCircle, { backgroundColor: config.bg }]}>
          {config.icon}
        </View>

        {/* Body */}
        <View style={styles.rowBody}>
          <View style={styles.rowTopLine}>
            <AppText
              type="bold"
              style={[styles.notifTitle, !unread && styles.notifTitleRead]}
              numberOfLines={1}
            >
              {item.title}
            </AppText>
            <AppText style={styles.timeLabel}>
              {item.createdAt
                ? formatDistanceToNow(new Date(item.createdAt), {
                    addSuffix: false,
                  })
                : ""}
            </AppText>
          </View>

          <AppText style={styles.notifMessage} numberOfLines={2}>
            {item.message}
          </AppText>

          <View style={styles.metaRow}>
            <View style={[styles.typePill, { backgroundColor: config.bg }]}>
              <AppText
                type="bold"
                style={[styles.typePillText, { color: config.accent }]}
              >
                {getTypeLabel(item.type)}
              </AppText>
            </View>
            {unread && <View style={styles.unreadDot} />}
          </View>
        </View>

        <ChevronRight
          size={16}
          color={COLORS.muted}
          style={{ marginLeft: 6 }}
        />
      </TouchableOpacity>
    );
  };

  const showShimmer = loading && !refreshing && notifications.length === 0;

  return (
    <SafeAreaView style={styles.container}>
      {/* Minimal Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <AppText type="bold" style={styles.headerTitle}>
            Inbox
          </AppText>
          {unreadCount > 0 && (
            <View style={styles.headerBadge}>
              <AppText type="bold" style={styles.headerBadgeText}>
                {unreadCount}
              </AppText>
            </View>
          )}
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.iconBtn, searchOpen && styles.iconBtnActive]}
            onPress={() => {
              if (searchOpen) setSearchQuery("");
              setSearchOpen((v) => !v);
            }}
            activeOpacity={0.75}
          >
            {searchOpen ? (
              <X size={18} color={COLORS.black} />
            ) : (
              <Search size={18} color={COLORS.black} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.markAllBtn, unreadCount === 0 && { opacity: 0.45 }]}
            onPress={() => unreadCount > 0 && dispatch(markAllAsRead())}
            disabled={unreadCount === 0}
            activeOpacity={0.75}
          >
            <CheckCheck size={16} color={COLORS.black} />
            <AppText type="bold" style={styles.markAllText}>
              Read all
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <View style={styles.searchWrap}>
          <View style={styles.searchBar}>
            <Search size={16} color={COLORS.muted} />
            <TextInput
              placeholder="Filter by title, message, or type..."
              style={styles.input}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholderTextColor={COLORS.muted}
              autoFocus
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <X size={16} color={COLORS.muted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Segmented Filter Pills */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScroll}
        >
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => setActiveTab(t.key)}
                activeOpacity={0.75}
                style={[styles.tabPill, active && styles.tabPillActive]}
              >
                <AppText
                  type={active ? "bold" : "regular"}
                  style={[styles.tabText, active && styles.tabTextActive]}
                >
                  {t.label}
                </AppText>
                {typeof t.count === "number" && t.count > 0 && (
                  <View
                    style={[styles.tabCount, active && styles.tabCountActive]}
                  >
                    <AppText
                      type="bold"
                      style={[
                        styles.tabCountText,
                        active && styles.tabCountTextActive,
                      ]}
                    >
                      {t.count}
                    </AppText>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Feed */}
      {showShimmer ? (
        <ShimmerList />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <AppText type="bold" style={styles.sectionHeaderText}>
                {section.title}
              </AppText>
              <AppText style={styles.sectionCount}>
                {section.data.length}
              </AppText>
            </View>
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Bell size={28} color={COLORS.muted} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                {activeTab === "unread"
                  ? "All caught up"
                  : searchQuery
                    ? "No matching notifications"
                    : "Nothing here yet"}
              </AppText>
              <AppText style={styles.emptySubtitle}>
                {activeTab === "unread"
                  ? "You have no unread notifications right now."
                  : "Activity from your family and chats will appear here."}
              </AppText>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
    },

    // Header
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 12,
    },
    headerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    headerTitle: {
      fontSize: 24,
      color: COLORS.black,
      letterSpacing: -0.4,
    },
    headerBadge: {
      backgroundColor: COLORS.primary,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 10,
    },
    headerBadgeText: {
      fontSize: 12,
      color: "#1A1A1A",
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
    },
    iconBtnActive: {
      borderColor: COLORS.primary,
      backgroundColor: COLORS.primaryMuted,
    },
    markAllBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      height: 36,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    markAllText: {
      fontSize: 12.5,
      color: COLORS.black,
    },

    // Search
    searchWrap: {
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: COLORS.surface,
      paddingHorizontal: 14,
      borderRadius: 12,
      height: 42,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    input: {
      flex: 1,
      marginLeft: 8,
      color: COLORS.black,
      fontSize: 14,
    },

    // Filter Tabs
    tabsWrap: {
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: COLORS.border,
    },
    tabsScroll: {
      paddingHorizontal: 16,
      gap: 8,
    },
    tabPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    tabPillActive: {
      backgroundColor: COLORS.primary,
      borderColor: COLORS.primary,
    },
    tabText: {
      fontSize: 13,
      color: COLORS.textGrey,
    },
    tabTextActive: {
      color: "#1A1A1A",
    },
    tabCount: {
      backgroundColor: COLORS.background,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 8,
    },
    tabCountActive: {
      backgroundColor: "rgba(0,0,0,0.14)",
    },
    tabCountText: {
      fontSize: 11,
      color: COLORS.black,
    },
    tabCountTextActive: {
      color: "#1A1A1A",
    },

    // Section List
    listContent: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 90,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingTop: 18,
      paddingBottom: 8,
      paddingHorizontal: 4,
    },
    sectionHeaderText: {
      fontSize: 11.5,
      color: COLORS.muted,
      textTransform: "uppercase",
      letterSpacing: 0.8,
    },
    sectionCount: {
      fontSize: 11.5,
      color: COLORS.muted,
    },
    sectionGroup: {
      backgroundColor: COLORS.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: COLORS.border,
      overflow: "hidden",
    },

    // Feed Rows
    row: {
      position: "relative",
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
      paddingHorizontal: 14,
      backgroundColor: COLORS.surface,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderBottomWidth: 1,
      borderColor: COLORS.border,
    },
    rowFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
    },
    rowLast: {
      borderBottomLeftRadius: 16,
      borderBottomRightRadius: 16,
    },
    rowUnread: {
      backgroundColor: COLORS.unreadBg,
    },
    unreadBar: {
      position: "absolute",
      left: 0,
      top: 10,
      bottom: 10,
      width: 3,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
      backgroundColor: COLORS.primary,
    },
    iconCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 12,
    },
    rowBody: {
      flex: 1,
    },
    rowTopLine: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      marginBottom: 3,
    },
    notifTitle: {
      flex: 1,
      fontSize: 14,
      color: COLORS.black,
    },
    notifTitleRead: {
      opacity: 0.85,
    },
    timeLabel: {
      fontSize: 11,
      color: COLORS.muted,
    },
    notifMessage: {
      fontSize: 13,
      color: COLORS.textGrey,
      lineHeight: 18,
      marginBottom: 7,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    typePill: {
      paddingHorizontal: 8,
      paddingVertical: 2.5,
      borderRadius: 6,
    },
    typePillText: {
      fontSize: 10.5,
      letterSpacing: 0.2,
    },
    unreadDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: COLORS.primary,
    },

    // Empty State
    emptyContainer: {
      alignItems: "center",
      justifyContent: "center",
      marginTop: 72,
      paddingHorizontal: 32,
    },
    emptyIconCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: COLORS.surface,
      borderWidth: 1,
      borderColor: COLORS.border,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 14,
    },
    emptyTitle: {
      fontSize: 16,
      color: COLORS.black,
    },
    emptySubtitle: {
      fontSize: 13,
      color: COLORS.textGrey,
      marginTop: 5,
      textAlign: "center",
      lineHeight: 18,
    },
  };
});

export default NotificationsPage;
