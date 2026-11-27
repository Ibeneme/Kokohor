import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Animated,
  } from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { isToday, isYesterday, format } from "date-fns";
import {
  Plus,
  Search,
  Users,
  Bell,
  Sparkles,
  Hash,
  ArrowRight,
  Crown,
  ShieldCheck,
  BellOff,
} from "lucide-react-native";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { activeSnooze, isFamilyBlocked } from "@/src/redux/slices/moderationSlice";
import { AppText } from "@/src/ui/AppText";
import {
  getFamilies,
  getFamilyByInviteCode,
} from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchNotifications } from "@/src/redux/slices/notificationSlice";
import { fetchFamilyFeed, fetchUnreadCounts, FeedContent } from "@/src/redux/slices/feedSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";

import { makeThemedStyles } from "@/src/theme/themed";

import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
// ---------- Native Animated Shimmer Component ----------
const ShimmerPlaceholder = ({ style }: { style?: any }) => {
  const styles = useStyles();

  const { colors } = useTheme();
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const shimmerAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: true,
        }),
      ]),
    );
    shimmerAnimation.start();
    return () => shimmerAnimation.stop();
  }, [animatedValue]);

  const opacity = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.85],
  });

  return (
    <Animated.View
      style={[styles.shimmerBase, { backgroundColor: colors.border }, style, { opacity }]}
    />
  );
};

// ---------- Full Home Screen Skeleton Loader ----------
const HomeSkeletonLoader = () => {
  const styles = useStyles();
  return (
  <View style={styles.skeletonWrapper}>
    <View style={styles.skeletonHeader}>
      <View>
        <ShimmerPlaceholder
          style={{ width: 80, height: 14, borderRadius: 4, marginBottom: 8 }}
        />
        <ShimmerPlaceholder
          style={{ width: 140, height: 26, borderRadius: 6 }}
        />
      </View>
      <ShimmerPlaceholder style={{ width: 46, height: 46, borderRadius: 16 }} />
    </View>

    <ShimmerPlaceholder
      style={{
        width: 180,
        height: 28,
        borderRadius: 6,
        marginTop: 24,
        marginBottom: 18,
      }}
    />
    <ShimmerPlaceholder
      style={{ width: "100%", height: 52, borderRadius: 18, marginBottom: 20 }}
    />
    <View style={{ gap: 12 }}>
      <ShimmerPlaceholder
        style={{ width: "100%", height: 80, borderRadius: 20 }}
      />
      <ShimmerPlaceholder
        style={{ width: "100%", height: 80, borderRadius: 20 }}
      />
      <ShimmerPlaceholder
        style={{ width: "100%", height: 80, borderRadius: 20 }}
      />
    </View>
  </View>
);
};


/** WhatsApp-style "last activity" timestamp: time today, "Yesterday", or a short date. */
function formatPreviewTimestamp(iso?: string) {
  if (!iso) return "";
  const date = new Date(iso);
  if (isNaN(date.getTime())) return "";
  if (isToday(date)) return format(date, "h:mm a");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "d MMM");
}

const TYPE_ACTION_LABEL: Record<string, string> = {
  news: "shared news",
  task: "added a task",
  poll: "started a poll",
  suggestion: "made a suggestion",
  report: "submitted a report",
  feature: "posted an update",
  feature_note: "posted an update",
  note: "added a note",
  family_post: "posted in the family",
  donation: "started a donation",
};

/** WhatsApp-style last-message preview line for a family's most recent feed item. */
function previewLabelFor(content?: FeedContent) {
  if (!content) return "No messages yet — say hello";
  if (content.type === "message") {
    return content.body?.trim() || "Message";
  }
  if (content.type === "group_call") {
    return content.title || "Group call";
  }
  if (content.type === "activity") {
    const who = typeof content.author === "object" ? content.author?.firstName : undefined;
    const what = content.title ? `: ${content.title}` : "";
    return `${who || "Someone"} posted an update${what}`;
  }
  const author =
    typeof content.author === "object" ? content.author?.firstName : undefined;
  const action = TYPE_ACTION_LABEL[content.type] || "posted an update";
  return author ? `${author} ${action}` : `Someone ${action}`;
}

const HomePage = () => {
  const styles = useStyles();

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors, typeStyle } = useTheme();

  const familyState = useSelector((state: RootState) => state.family);
  const families = familyState?.families || [];

  const { user } = useSelector((state: RootState) => state.user);
  const { unreadCount: globalNotificationsCount } = useSelector(
    (state: RootState) => state.notifications,
  );
  const feedFamilyIds = useSelector((state: RootState) => state.feed.familyIds);
  const unreadByFamily = useSelector((state: RootState) => state.feed.unreadByFamily);
  const moderation = useSelector((state: RootState) => state.moderation);
  const feedById = useSelector((state: RootState) => state.feed.byId);

  const [isSyncing, setIsSyncing] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [localSearch, setLocalSearch] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [isSearchingCode, setIsSearchingCode] = useState(false);
  const [currentQuote] = useState(
    "Your heritage preservation starts here.",
  );

  const fadeAnim = useRef(new Animated.Value(1)).current;

  const syncData = async (showShimmer = true) => {
    if (showShimmer) setIsSyncing(true);
    try {
      await Promise.all([
        dispatch(getFamilies()),
        dispatch(fetchUserProfile()),
        dispatch(fetchNotifications()),
        dispatch(fetchUnreadCounts()),
      ]);
    } catch (error) {
      console.error("Failed to sync home data:", error);
    } finally {
      setIsSyncing(false);
      setIsRefreshing(false);
    }
  };

  // Silently update data every time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      // Only show full skeleton on first load when there is no data yet
      syncData(families.length === 0);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [families.length]),
  );

  // One lightweight fetch per family to populate a "last activity" preview —
  // skipped for any family whose feed is already loaded elsewhere (e.g. the
  // Home tab), so this never clobbers an already-fetched fuller page.
  const familyIdsKey = useMemo(() => families.map((f) => f._id).join(","), [families]);
  useEffect(() => {
    families.forEach((f) => {
      if (!feedFamilyIds[f._id]) {
        dispatch(fetchFamilyFeed({ familyId: f._id, page: 1, limit: 1 }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, familyIdsKey]);

  const onRefresh = () => {
    setIsRefreshing(true);
    syncData(false);
  };

  const handleJoinByCode = async () => {
    const trimmedCode = inviteCode.trim();
    if (!trimmedCode) return;
    setIsSearchingCode(true);
    try {
      const result = await dispatch(
        getFamilyByInviteCode(trimmedCode),
      ).unwrap();
      router.push(`/(routers)/family/${result?.family._id}`);
      setInviteCode("");
    } catch (err: any) {
      appAlert("Invalid Entry", "The invite code provided is incorrect.");
    } finally {
      setIsSearchingCode(false);
    }
  };

  const filteredFamilies = families.filter((f) =>
    f?.familyName?.toLowerCase().includes(localSearch.toLowerCase()),
  );

  if (isSyncing && families.length === 0) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <HomeSkeletonLoader />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <Animated.View style={{ opacity: fadeAnim, flex: 1 }}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <AppText style={[styles.greeting, { color: colors.textMuted }]} type="regular">
              Hi, welcome
            </AppText>
            <View style={styles.userGreet}>
              <AppText type="bold" style={[styles.userName, { color: colors.text }]}>
                {user?.firstName || "Hello"}
              </AppText>
              <Crown size={18} color={colors.text} style={{ marginLeft: 6 }} />
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.headerBtn, { backgroundColor: colors.surface }]}
              onPress={() => router.push("/(tabs)/notifications")}
              activeOpacity={0.7}
            >
              <Bell size={20} color={colors.text} />
              {globalNotificationsCount > 0 && (
                <View style={[styles.notifBadge, { backgroundColor: colors.danger }]} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        <KeyboardAvoider>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={colors.text}
            />
          }
        >
          <AppText type="bold" style={[styles.pageTitle, { color: colors.text }]}>
            Your Family Circles
          </AppText>

          {/* Search */}
          <View style={styles.searchRow}>
            <View style={[styles.searchBox, { backgroundColor: colors.surface }]}>
              <Search size={18} color={colors.textMuted} />
              <TextInput
                placeholder="Search families..."
                style={[styles.searchInput, { color: colors.text }]}
                value={localSearch}
                onChangeText={setLocalSearch}
                placeholderTextColor={colors.placeholder}
              />
            </View>
          </View>

          {/* Quote */}
          <View style={[styles.quoteBox, { backgroundColor: colors.primary }]}>
            <View style={styles.quoteIcon}>
              <Sparkles size={16} color={colors.primaryText} />
            </View>
            <AppText style={[styles.quoteText, { color: colors.primaryText }]} type="medium">
              {currentQuote}
            </AppText>
          </View>

          {/* Join by Invite */}
          <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>
            <View style={styles.sectionLabelRow}>
              <ShieldCheck size={15} color={colors.text} />
              <AppText type="bold" style={[styles.sectionLabel, { color: colors.text }]}>
                Join by Invite Code
              </AppText>
            </View>

            <View style={styles.inviteRow}>
              <View style={[styles.inviteInputWrap, { backgroundColor: colors.inputBackground }]}>
                <Hash size={18} color={colors.textMuted} />
                <TextInput
                  placeholder="Enter invite code"
                  style={[styles.inviteInput, { color: colors.text }]}
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  placeholderTextColor={colors.placeholder}
                  autoCapitalize="characters"
                />
              </View>

              <TouchableOpacity
                style={[styles.inviteGoBtn, { backgroundColor: colors.primary }]}
                onPress={handleJoinByCode}
                activeOpacity={0.85}
              >
                {isSearchingCode ? (
                  <ShimmerPlaceholder
                    style={{ width: 20, height: 20, borderRadius: 10 }}
                  />
                ) : (
                  <ArrowRight size={20} color={colors.primaryText} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Create Family */}
          <TouchableOpacity
            style={[styles.createBtn, { backgroundColor: colors.card }]}
            onPress={() => router.push("/(routers)/family/CreateFamily")}
            activeOpacity={0.85}
          >
            <View style={styles.createLeft}>
              <View style={[styles.createIconBox, { backgroundColor: colors.primary }]}>
                <Plus size={16} color={colors.primaryText} />
              </View>
              <View>
                <AppText type="bold" style={[styles.createBtnText, { color: colors.text }]}>
                  Start a New Family Circle
                </AppText>
                <AppText style={[styles.createSubText, { color: colors.textMuted }]}>
                  Create your own sanctuary
                </AppText>
              </View>
            </View>
            <ArrowRight size={18} color={colors.textMuted} />
          </TouchableOpacity>

          {/* Section Header */}
          <View style={styles.listHeader}>
            <AppText type="bold" style={[styles.listTitle, { color: colors.text }]}>
              Chats
            </AppText>
            <AppText style={[styles.seeAll, { color: colors.textMuted }]}>
              {filteredFamilies.length} total
            </AppText>
          </View>

          {/* Family chat rows — WhatsApp-style */}
          <View style={{ gap: 2 }}>
            {filteredFamilies.map((item, index) => {
              const blocked = isFamilyBlocked(moderation, item._id);
              const snoozed = !!activeSnooze(moderation, "family", item._id);
              const totalUnread = blocked ? 0 : unreadByFamily[item._id] || 0;
              const isLast = index === filteredFamilies.length - 1;

              const lastId = feedFamilyIds[item._id]?.[0];
              const lastItem = lastId ? feedById[lastId] : undefined;

              return (
                <TouchableOpacity
                  key={item?._id || index}
                  style={[
                    styles.chatRow,
                    { borderBottomColor: colors.divider },
                    isLast && { marginBottom: 120, borderBottomWidth: 0 },
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: "/family/chat",
                      params: { familyId: item._id, familyName: item.familyName },
                    })
                  }
                  activeOpacity={0.7}
                >
                  <FamilyAvatar
                    name={item.familyName}
                    photo={(item as any).familyPhoto}
                    seed={item._id}
                    size={50}
                  />

                  <View style={styles.chatRowBody}>
                    <View style={styles.chatRowTop}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
                        <AppText
                          type="bold"
                          style={[styles.chatRowName, { color: colors.text, flexShrink: 1 }]}
                          numberOfLines={1}
                        >
                          {item.familyName}
                        </AppText>
                        {snoozed && !blocked && <BellOff size={13} color={colors.textMuted} />}
                        {blocked && (
                          <AppText style={{ fontSize: 11, color: colors.danger }}>Blocked</AppText>
                        )}
                      </View>
                      <AppText style={[styles.chatRowTime, { color: colors.textMuted }]}>
                        {formatPreviewTimestamp(lastItem?.createdAt)}
                      </AppText>
                    </View>

                    <View style={styles.chatRowBottom}>
                      <AppText
                        style={[
                          styles.chatRowPreview,
                          { color: totalUnread > 0 ? colors.text : colors.textMuted },
                        ]}
                        numberOfLines={1}
                      >
                        {previewLabelFor(lastItem)}
                      </AppText>

                      {totalUnread > 0 && (
                        <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
                          <AppText type="bold" style={[styles.unreadText, { color: colors.primaryText }]}>
                            {totalUnread > 99 ? "99+" : totalUnread}
                          </AppText>
                        </View>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {filteredFamilies.length === 0 && (
            <View style={[styles.emptyState, { marginBottom: 120 }]}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.surface }]}>
                <Users size={28} color={colors.textMuted} />
              </View>
              <AppText type="bold" style={[styles.emptyTitle, { color: colors.text }]}>
                No family circles yet
              </AppText>
              <AppText style={[styles.emptyText, { color: colors.textMuted }]}>
                Create one or join with an invite code
              </AppText>
            </View>
          )}
        </ScrollView>
        </KeyboardAvoider>
      </Animated.View>
    </SafeAreaView>
  );
};

export default HomePage;

const useStyles = makeThemedStyles((c) => {
  return {
  container: {
    flex: 1,
  },
  shimmerBase: {
    overflow: "hidden",
  },
  skeletonWrapper: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  skeletonHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  // Header
  header: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  greeting: {
    fontSize: 14,
    marginBottom: 2,
  },
  userGreet: {
    flexDirection: "row",
    alignItems: "center",
  },
  userName: {
    fontSize: 28,
    letterSpacing: -0.6,
  },
  headerActions: {
    flexDirection: "row",
    gap: 10,
  },
  headerBtn: {
    width: 46,
    height: 46,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  notifBadge: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  scrollContent: {
    paddingHorizontal: 12,
    paddingBottom: 40, // base padding; last item gets extra 120
  },

  pageTitle: {
    fontSize: 26,
    marginTop: 18,
    marginBottom: 18,
    letterSpacing: -0.5,
  },

  // Search
  searchRow: {
    marginBottom: 20,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    paddingHorizontal: 16,
    height: 52,
  },
  searchInput: {
    flex: 1,
    marginLeft: 12,
    fontSize: 15,
  },

  // Quote
  quoteBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 20,
    marginBottom: 20,
    gap: 14,
  },
  quoteIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  quoteText: {
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },

  // Section Card
  sectionCard: {
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
  },
  sectionLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 14,
  },

  // Invite
  inviteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  inviteInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 50,
  },
  inviteInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 15,
  },
  inviteGoBtn: {
    width: 50,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  // Create button
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 18,
    marginBottom: 24,
  },
  createLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  createIconBox: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  createBtnText: {
    fontSize: 14,
  },
  createSubText: {
    fontSize: 11,
    marginTop: 1,
  },

  // List Header
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  listTitle: {
    fontSize: 17,
  },
  seeAll: {
    fontSize: 13,
  },

  // WhatsApp-style chat rows
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  groupAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  groupAvatarText: {
    fontSize: 17,
  },
  chatRowBody: {
    flex: 1,
  },
  chatRowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  chatRowName: {
    fontSize: 16,
    flex: 1,
    marginRight: 8,
  },
  chatRowTime: {
    fontSize: 12,
  },
  chatRowBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chatRowPreview: {
    fontSize: 13.5,
    flex: 1,
    marginRight: 8,
  },
  unreadBadge: {
    paddingHorizontal: 7,
    height: 20,
    minWidth: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  unreadText: {
    fontSize: 11,
  },

  // Empty
  emptyState: {
    alignItems: "center",
    paddingVertical: 56,
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
  },
  emptyText: {
    fontSize: 14,
  },
};
});
