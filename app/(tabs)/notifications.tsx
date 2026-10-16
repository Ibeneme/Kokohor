import React, {
  useEffect,
  useCallback,
  useState,
  useMemo,
  useRef,
} from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  TextInput,
  Animated,
} from "react-native";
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
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import {
  fetchNotifications,
  markAsRead,
  markAllAsRead,
} from "@/src/redux/slices/notificationSlice";
import { formatDistanceToNow } from "date-fns";

const COLORS = {
  primary: "#EAB308",
  primaryMuted: "#FEF9C3",
  black: "#111827",
  background: "#FAFAFA",
  surface: "#FFFFFF",
  border: "#F3F4F6",
  textGrey: "#6B7280",
  muted: "#9CA3AF",
  danger: "#EF4444",
  dangerBg: "#FEF2F2",
  success: "#10B981",
  successBg: "#F0FDF4",
  overlay: "rgba(0,0,0,0.5)",
  unreadBg: "#FEFCE8",
  // Pastel icon container colors matching reference style
  blueBg: "#EFF6FF",
  blueIcon: "#3B82F6",
  orangeBg: "#FFF7ED",
  orangeIcon: "#F97316",
  purpleBg: "#F5F3FF",
  purpleIcon: "#8B5CF6",
  greenBg: "#F0FDF4",
  greenIcon: "#10B981",
  yellowBg: "#FEFCE8",
  yellowIcon: "#CA8A04",
};

const getTypeLabel = (type: string) => {
  const labels: Record<string, string> = {
    NEW_SUGGESTION: "Suggestion",
    NEW_TASK: "Task",
    NEW_DONATION: "Fundraiser",
    DONATION_CREATED: "Fundraiser",
    DONATION_UPDATED: "Fund Update",
    DONATION_DELETED: "Fund Closed",
    MEMBER_JOINED: "New Member",
    FAMILY_INVITE: "Family Invite",
    POLL_CREATED: "New Poll",
    REPORT_SUBMITTED: "Report",
    NEWS_UPDATE: "Family News",
    FAMILY_JOIN_REQUEST: "Join Request",
  };
  return labels[type] || "Update";
};

const getNotificationConfig = (type: string) => {
  const iconProps = { size: 18, strokeWidth: 2.2 };
  switch (type) {
    case "DONATION_CREATED":
    case "NEW_DONATION":
      return {
        icon: <Heart {...iconProps} color={COLORS.danger} />,
        bg: COLORS.dangerBg,
      };
    case "NEW_SUGGESTION":
      return {
        icon: <Lightbulb {...iconProps} color={COLORS.yellowIcon} />,
        bg: COLORS.yellowBg,
      };
    case "NEW_TASK":
      return {
        icon: <ClipboardList {...iconProps} color={COLORS.blueIcon} />,
        bg: COLORS.blueBg,
      };
    case "POLL_CREATED":
      return {
        icon: <BarChart3 {...iconProps} color={COLORS.purpleIcon} />,
        bg: COLORS.purpleBg,
      };
    case "NEWS_UPDATE":
      return {
        icon: <Newspaper {...iconProps} color={COLORS.greenIcon} />,
        bg: COLORS.greenBg,
      };
    default:
      return {
        icon: <Bell {...iconProps} color={COLORS.blueIcon} />,
        bg: COLORS.blueBg,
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
  const anim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0.3,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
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
          borderRadius: 8,
          opacity: anim,
        },
        style,
      ]}
    />
  );
};

const NotificationShimmer = () => (
  <View style={styles.notifCard}>
    <ShimmerBlock
      width={42}
      height={42}
      style={{ borderRadius: 12, marginRight: 14 }}
    />
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <ShimmerBlock width={70} height={11} />
        <ShimmerBlock width={50} height={11} />
      </View>
      <ShimmerBlock width="80%" height={15} style={{ marginBottom: 8 }} />
      <ShimmerBlock width="95%" height={13} style={{ marginBottom: 4 }} />
      <ShimmerBlock width="60%" height={13} />
    </View>
  </View>
);

const ShimmerList = () => (
  <View style={styles.list}>
    {[1, 2, 3, 4, 5, 6].map((i) => (
      <NotificationShimmer key={i} />
    ))}
  </View>
);

// ─────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────
const NotificationsPage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const { notifications, loading, unreadCount } = useSelector(
    (state: RootState) => state.notifications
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
    if (!searchQuery.trim()) return notifications;
    const query = searchQuery.toLowerCase();
    return notifications.filter(
      (n: any) =>
        n.title?.toLowerCase().includes(query) ||
        n.message?.toLowerCase().includes(query)
    );
  }, [notifications, searchQuery]);

  const handleNotificationPress = (notification: any) => {
    if (!notification.isRead) dispatch(markAsRead(notification._id));
    router.push({
      pathname: "/family/[id]",
      params: { id: notification.familyId },
    });
  };

  const renderItem = ({ item }: { item: any }) => {
    const config = getNotificationConfig(item.type);
    return (
      <TouchableOpacity
        activeOpacity={0.75}
        style={[styles.notifCard, !item.isRead && styles.unreadCard]}
        onPress={() => handleNotificationPress(item)}
      >
        <View style={styles.iconWrapper}>
          <View style={[styles.iconCircle, { backgroundColor: config.bg }]}>
            {config.icon}
          </View>
          {!item.isRead && <View style={styles.unreadPulse} />}
        </View>

        <View style={styles.contentContainer}>
          <View style={styles.labelRow}>
            <AppText type="bold" style={styles.typeLabel}>
              {getTypeLabel(item.type)}
            </AppText>
            <AppText style={styles.timeLabel}>
              {item.createdAt
                ? formatDistanceToNow(new Date(item.createdAt), {
                    addSuffix: true,
                  })
                : ""}
            </AppText>
          </View>
          <AppText type="bold" style={styles.notifTitle}>
            {item.title}
          </AppText>
          <AppText style={styles.notifMessage} numberOfLines={2}>
            {item.message}
          </AppText>
        </View>
      </TouchableOpacity>
    );
  };

  const showShimmer = loading && !refreshing && notifications.length === 0;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header Section */}
      <View style={styles.header}>
        <View>
          <AppText type="bold" style={styles.headerTitle}>
            Notifications
          </AppText>
          <AppText style={styles.unreadSub}>
            {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
          </AppText>
        </View>
        <TouchableOpacity
          style={styles.markAllBtn}
          onPress={() => dispatch(markAllAsRead())}
          activeOpacity={0.75}
        >
          <CheckCheck size={18} color={COLORS.success} />
          <AppText type="bold" style={styles.markAllText}>
            Read All
          </AppText>
        </TouchableOpacity>
      </View>

      {/* Search Section */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Search size={18} color={COLORS.muted} />
          <TextInput
            placeholder="Search notifications..."
            style={styles.input}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor={COLORS.muted}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery("")}
              activeOpacity={0.7}
            >
              <X size={18} color={COLORS.muted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {showShimmer ? (
        <ShimmerList />
      ) : (
        <FlatList
          data={filteredNotifications}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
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
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: COLORS.blueBg },
                ]}
              >
                <Bell size={32} color={COLORS.blueIcon} />
              </View>
              <AppText type="bold" style={styles.emptyTitle}>
                Nothing here yet
              </AppText>
              <AppText style={styles.emptySubtitle}>
                We'll notify you when something happens.
              </AppText>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: {
    fontSize: 22,
    color: COLORS.black,
  },
  unreadSub: {
    fontSize: 13,
    color: COLORS.textGrey,
    marginTop: 2,
  },
  markAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.successBg,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 14,
    gap: 6,
  },
  markAllText: {
    fontSize: 12,
    color: COLORS.success,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 6,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.background,
    paddingHorizontal: 16,
    borderRadius: 16,
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  input: {
    flex: 1,
    marginLeft: 10,
    color: COLORS.black,
    fontSize: 14,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 40,
  },
  notifCard: {
    flexDirection: "row",
    padding: 16,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  unreadCard: {
    backgroundColor: COLORS.unreadBg,
    borderColor: COLORS.primaryMuted,
  },
  iconWrapper: {
    position: "relative",
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  unreadPulse: {
    position: "absolute",
    top: -2,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  contentContainer: {
    flex: 1,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  typeLabel: {
    fontSize: 11,
    color: COLORS.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  timeLabel: {
    fontSize: 11,
    color: COLORS.muted,
  },
  notifTitle: {
    fontSize: 14,
    color: COLORS.black,
    marginBottom: 3,
  },
  notifMessage: {
    fontSize: 13,
    color: COLORS.textGrey,
    lineHeight: 18,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 80,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    color: COLORS.black,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textGrey,
    marginTop: 6,
    textAlign: "center",
    paddingHorizontal: 40,
  },
});

export default NotificationsPage;
