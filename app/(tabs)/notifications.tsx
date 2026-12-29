import React, {
  useEffect,
  useCallback,
  useState,
  useMemo,
  useRef,
} from "react";
import { useReconnectSync } from "@/src/contexts/NetworkProvider";
import {
  View,
  SectionList,
  TouchableOpacity,
  RefreshControl,
  Animated,
  ScrollView,
  StyleSheet,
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
    inverse: c.textInverse,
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
      className="bg-border rounded-[6px]"
      style={[{ width, height, opacity: anim }, style]}
    />
  );
};

const ShimmerList = () => {
  const styles = useStyles();
  return (
    <View className="px-4 pt-3.5">
      <ShimmerBlock width={58} height={11} style={{ marginBottom: 10 }} />
      <View className="bg-card rounded-[16px] border border-border overflow-hidden">
        {[1, 2, 3, 4, 5].map((i, idx, arr) => (
          <View
            key={i}
            className="relative flex-row items-center py-3 px-3.5 bg-card border-l border-r border-border"
            style={[styles.row, idx === arr.length - 1 && { borderBottomWidth: 0 }]}
          >
            <ShimmerBlock
              width={38}
              height={38}
              style={{ borderRadius: 19, marginRight: 12 }}
            />
            <View className="flex-1">
              <View
                className="flex-row justify-between mb-2"
              >
                <ShimmerBlock width="60%" height={14} />
                <ShimmerBlock width={40} height={11} />
              </View>
              <ShimmerBlock
                width="88%"
                height={12}
                style={{ marginBottom: 7 }}
              />
              <ShimmerBlock
                width={64}
                height={18}
                style={{ borderRadius: 6 }}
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

  useReconnectSync("notifications", () => {
    dispatch(fetchNotifications());
  });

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

  const resetFilters = () => {
    setActiveTab("all");
    setSearchQuery("");
    setSearchOpen(false);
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
        className={`relative flex-row items-center py-3 px-3.5 border-l border-r border-border ${unread ? "bg-surface-alt" : "bg-card"} ${isFirst ? "border-t rounded-tl-[16px] rounded-tr-[16px]" : ""} ${isLast ? "rounded-bl-[16px] rounded-br-[16px]" : ""}`}
        style={[styles.row, isLast && styles.rowLast]}
      >
        {unread && <View className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-tr-[3px] rounded-br-[3px] bg-primary" />}

        <View className="w-9.5 h-9.5 rounded-[19px] items-center justify-center mr-3" style={{ backgroundColor: config.bg }}>
          {config.icon}
        </View>

        <View className="flex-1">
          <View className="flex-row items-center justify-between gap-2 mb-0.5">
            <AppText
              type="bold"
              className={`flex-1 text-[14px] text-text ${!unread ? "opacity-82" : ""}`}
              numberOfLines={1}
            >
              {item.title}
            </AppText>
            <AppText className="text-[11px] text-placeholder">
              {item.createdAt
                ? formatDistanceToNow(new Date(item.createdAt), {
                    addSuffix: false,
                  })
                : ""}
            </AppText>
          </View>

          <AppText className="text-[12.5px] text-text-muted leading-[17.5px] mb-1.5" numberOfLines={2}>
            {item.message}
          </AppText>

          <View className="flex-row items-center gap-[7px]">
            <View className="px-2 py-0.5 rounded-[6px]" style={{ backgroundColor: config.bg }}>
              <AppText
                type="bold"
                className="text-[10.5px] tracking-[0.2px]"
                style={{ color: config.accent }}
              >
                {getTypeLabel(item.type)}
              </AppText>
            </View>
            {unread && <View className="w-1.5 h-1.5 rounded-[3px] bg-primary" />}
          </View>
        </View>

        <ChevronRight
          size={16}
          color={COLORS.muted}
          style={{ marginLeft: 4 }}
        />
      </TouchableOpacity>
    );
  };

  const showShimmer = loading && !refreshing && notifications.length === 0;
  const hasActiveFilter = activeTab !== "all" || searchQuery.trim().length > 0;

  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* Header */}
      <View className="flex-row justify-between items-center px-4.5 pt-2.5 pb-3">
        <View>
          <AppText type="bold" className="text-[24px] text-text tracking-[-0.4px]">
            Notifications
          </AppText>
          <AppText className="text-[12.5px] text-text-muted mt-px">
            {unreadCount > 0
              ? `${unreadCount} unread update${unreadCount === 1 ? "" : "s"}`
              : "All caught up"}
          </AppText>
        </View>

        <View className="flex-row items-center gap-2">
          <TouchableOpacity
            className={`w-9 h-9 rounded-[12px] border items-center justify-center ${searchOpen ? "bg-primary-soft border-primary" : "bg-card border-border"}`}
            onPress={() => {
              if (searchOpen) setSearchQuery("");
              setSearchOpen((v) => !v);
            }}
            activeOpacity={0.75}
            accessibilityLabel="Search notifications"
          >
            {searchOpen ? (
              <X size={17} color={COLORS.black} />
            ) : (
              <Search size={17} color={COLORS.black} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            className={`flex-row items-center gap-1.5 h-9 px-3 rounded-[12px] bg-card border border-border ${unreadCount === 0 ? "opacity-45" : ""}`}
            onPress={() => unreadCount > 0 && dispatch(markAllAsRead())}
            disabled={unreadCount === 0}
            activeOpacity={0.75}
          >
            <CheckCheck size={15} color={COLORS.black} />
            <AppText type="bold" className="text-[12.5px] text-text">
              Read all
            </AppText>
          </TouchableOpacity>
        </View>
      </View>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <View className="px-4 pb-2.5">
          <View className="flex-row items-center bg-card px-3.5 rounded-[12px] h-10.5 border border-border">
            <Search size={16} color={COLORS.muted} />
            <TextInput
              placeholder="Search title, message, or type..."
              className="flex-1 ml-2 text-text text-[14px]"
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

      {/* Filter Pills */}
      <View className="pb-3 border-b-border" style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="px-4 gap-2"
        >
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => setActiveTab(t.key)}
                activeOpacity={0.75}
                className={`flex-row items-center gap-1.5 px-3.5 py-[7px] rounded-[20px] border ${active ? "bg-text border-text" : "bg-card border-border"}`}
              >
                <AppText
                  type="bold"
                  className={`text-[13px] ${active ? "text-text-inverse" : "text-text-muted"}`}
                >
                  {t.label}
                </AppText>
                {typeof t.count === "number" && t.count > 0 && (
                  <View
                    className="px-1.5 py-px rounded-[8px] bg-primary"
                  >
                    <AppText
                      type="bold"
                      className="text-[10.5px] text-[#1A1A1A]"
                    >
                      {t.count > 99 ? "99+" : t.count}
                    </AppText>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Grouped Feed */}
      {showShimmer ? (
        <ShimmerList />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View className="flex-row items-center justify-between pt-4 pb-2 px-1">
              <AppText type="bold" className="text-[11px] text-placeholder uppercase tracking-[0.8px]">
                {section.title}
              </AppText>
              <AppText className="text-[11px] text-placeholder">
                {section.data.length}
              </AppText>
            </View>
          )}
          contentContainerClassName="px-4 pt-1 pb-24"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.primary}
            />
          }
          ListEmptyComponent={
            <View className="items-center justify-center mt-14 p-7 rounded-[18px] bg-card border border-border">
              <View className="w-13.5 h-13.5 rounded-[27px] bg-background border border-border items-center justify-center mb-3">
                <Bell size={26} color={COLORS.muted} />
              </View>
              <AppText type="bold" className="text-[15.5px] text-text">
                {activeTab === "unread"
                  ? "All caught up"
                  : searchQuery.trim()
                    ? "No matching notifications"
                    : "Nothing here yet"}
              </AppText>
              <AppText className="text-[13px] text-text-muted mt-[5px] text-center leading-[18px]">
                {activeTab === "unread"
                  ? "You have no unread notifications right now."
                  : searchQuery.trim()
                    ? `No updates match "${searchQuery.trim()}".`
                    : "Activity from your family and circles will appear here."}
              </AppText>
              {hasActiveFilter && (
                <TouchableOpacity
                  className="mt-3.5 bg-text px-4 py-[9px] rounded-[14px]"
                  onPress={resetFilters}
                  activeOpacity={0.8}
                >
                  <AppText type="bold" className="text-[12.5px] text-text-inverse">
                    Reset filters
                  </AppText>
                </TouchableOpacity>
              )}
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

    // Filter Pills
    tabsWrap: { borderBottomWidth: StyleSheet.hairlineWidth },

    // Feed Rows
    row: { borderBottomWidth: StyleSheet.hairlineWidth },
    rowLast: { borderBottomWidth: 1 },

  };
});

export default NotificationsPage;
