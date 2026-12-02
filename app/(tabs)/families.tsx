import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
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
  Hash,
  ArrowRight,
  BellOff,
  X,
} from "lucide-react-native";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import {
  activeSnooze,
  isFamilyBlocked,
} from "@/src/redux/slices/moderationSlice";
import { AppText } from "@/src/ui/AppText";
import {
  getFamilies,
  getFamilyByInviteCode,
} from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchNotifications } from "@/src/redux/slices/notificationSlice";
import {
  fetchFamilyFeed,
  fetchUnreadCounts,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";

const ShimmerPlaceholder = ({ style }: { style?: any }) => {
  const { colors } = useTheme();
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 1,
          duration: 850,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0,
          duration: 850,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animatedValue]);

  const opacity = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.85],
  });

  return (
    <Animated.View
      style={[
        { backgroundColor: colors.border, overflow: "hidden" },
        style,
        { opacity },
      ]}
    />
  );
};

const HomeSkeletonLoader = () => {
  const styles = useStyles();
  return (
    <View style={styles.skeletonWrapper}>
      <View style={styles.skeletonHeader}>
        <ShimmerPlaceholder
          style={{ width: 130, height: 24, borderRadius: 6 }}
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <ShimmerPlaceholder
            style={{ width: 36, height: 36, borderRadius: 12 }}
          />
          <ShimmerPlaceholder
            style={{ width: 36, height: 36, borderRadius: 12 }}
          />
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          gap: 10,
          marginTop: 16,
          marginBottom: 20,
        }}
      >
        <ShimmerPlaceholder style={{ flex: 1, height: 64, borderRadius: 16 }} />
        <ShimmerPlaceholder style={{ flex: 1, height: 64, borderRadius: 16 }} />
      </View>

      <View style={{ gap: 10 }}>
        <ShimmerPlaceholder
          style={{ width: "100%", height: 70, borderRadius: 16 }}
        />
        <ShimmerPlaceholder
          style={{ width: "100%", height: 70, borderRadius: 16 }}
        />
        <ShimmerPlaceholder
          style={{ width: "100%", height: 70, borderRadius: 16 }}
        />
      </View>
    </View>
  );
};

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

function previewLabelFor(content?: FeedContent) {
  if (!content) return "No messages yet — say hello";
  if (content.type === "message") {
    return content.body?.trim() || "Message";
  }
  if (content.type === "group_call") {
    return content.title || "Group call";
  }
  if (content.type === "activity") {
    const who =
      typeof content.author === "object"
        ? content.author?.firstName
        : undefined;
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
  const { colors } = useTheme();

  const familyState = useSelector((state: RootState) => state.family);
  const families = familyState?.families || [];

  const { user } = useSelector((state: RootState) => state.user);
  const { unreadCount: globalNotificationsCount } = useSelector(
    (state: RootState) => state.notifications,
  );
  const feedFamilyIds = useSelector((state: RootState) => state.feed.familyIds);
  const unreadByFamily = useSelector(
    (state: RootState) => state.feed.unreadByFamily,
  );
  const moderation = useSelector((state: RootState) => state.moderation);
  const feedById = useSelector((state: RootState) => state.feed.byId);

  const [isSyncing, setIsSyncing] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [isSearchingCode, setIsSearchingCode] = useState(false);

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

  useFocusEffect(
    useCallback(() => {
      syncData(families.length === 0);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [families.length]),
  );

  const familyIdsKey = useMemo(
    () => families.map((f) => f._id).join(","),
    [families],
  );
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
      setInviteOpen(false);
    } catch {
      appAlert("Invalid Entry", "The invite code provided is incorrect.");
    } finally {
      setIsSearchingCode(false);
    }
  };

  const lastItemByFamily = useMemo(() => {
    const map: Record<string, FeedContent | undefined> = {};
    families.forEach((f) => {
      let newest: FeedContent | undefined;
      let newestAt = -Infinity;
      (feedFamilyIds[f._id] || []).forEach((id) => {
        const item = feedById[id];
        const at = item ? new Date(item.createdAt).getTime() : NaN;
        if (item && !isNaN(at) && at > newestAt) {
          newest = item;
          newestAt = at;
        }
      });
      map[f._id] = newest;
    });
    return map;
  }, [families, feedFamilyIds, feedById]);

  const lastActivityAt = (f: any): number => {
    const t = lastItemByFamily[f._id]?.createdAt || f.updatedAt || f.createdAt;
    const n = t ? new Date(t).getTime() : 0;
    return isNaN(n) ? 0 : n;
  };

  const filteredFamilies = families
    .filter((f) =>
      f?.familyName?.toLowerCase().includes(localSearch.toLowerCase()),
    )
    .sort((a, b) => {
      const ba = isFamilyBlocked(moderation, a._id) ? 1 : 0;
      const bb = isFamilyBlocked(moderation, b._id) ? 1 : 0;
      if (ba !== bb) return ba - bb;
      return lastActivityAt(b) - lastActivityAt(a);
    });

  if (isSyncing && families.length === 0) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <HomeSkeletonLoader />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <Animated.View style={{ opacity: fadeAnim, flex: 1 }}>
        {/* Minimalist Header */}
        <View style={styles.header}>
          <View>
            <AppText type="bold" style={styles.headerTitle}>
              Circles
            </AppText>
            <AppText style={styles.headerSub}>
              Welcome back, {user?.firstName || "friend"}
            </AppText>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.iconBtn, searchOpen && styles.iconBtnActive]}
              onPress={() => {
                if (searchOpen) setLocalSearch("");
                setSearchOpen((v) => !v);
              }}
              activeOpacity={0.75}
            >
              {searchOpen ? (
                <X size={18} color={colors.text} />
              ) : (
                <Search size={18} color={colors.text} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => router.push("/(tabs)/notifications")}
              activeOpacity={0.75}
            >
              <Bell size={18} color={colors.text} />
              {globalNotificationsCount > 0 && (
                <View
                  style={[
                    styles.notifBadge,
                    { backgroundColor: colors.danger },
                  ]}
                />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Expandable Search */}
        {searchOpen && (
          <View style={styles.searchWrap}>
            <View style={styles.searchBox}>
              <Search size={16} color={colors.textMuted} />
              <TextInput
                placeholder="Search family circles..."
                style={styles.searchInput}
                value={localSearch}
                onChangeText={setLocalSearch}
                placeholderTextColor={colors.placeholder}
                autoFocus
              />
              {localSearch.length > 0 && (
                <TouchableOpacity onPress={() => setLocalSearch("")}>
                  <X size={16} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        <KeyboardAvoider>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
          >
            {/* 2-Column Quick Actions */}
            <View style={styles.actionGrid}>
              <TouchableOpacity
                style={[styles.actionCard, styles.actionCardPrimary]}
                onPress={() => router.push("/(routers)/family/CreateFamily")}
                activeOpacity={0.82}
              >
                <View style={styles.actionIconDark}>
                  <Plus size={18} color={colors.primaryText} />
                </View>
                <AppText type="bold" style={styles.actionTitlePrimary}>
                  New Circle
                </AppText>
                <AppText style={styles.actionSubPrimary}>
                  Start a family
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.actionCard,
                  inviteOpen && { borderColor: colors.primary },
                ]}
                onPress={() => setInviteOpen((v) => !v)}
                activeOpacity={0.82}
              >
                <View style={styles.actionIconNeutral}>
                  <Hash size={17} color={colors.text} />
                </View>
                <AppText type="bold" style={styles.actionTitle}>
                  Join by Code
                </AppText>
                <AppText style={styles.actionSub}>Enter invite code</AppText>
              </TouchableOpacity>
            </View>

            {/* Collapsible Invite Code Input */}
            {inviteOpen && (
              <View style={styles.inviteCard}>
                <View style={styles.inviteInputWrap}>
                  <Hash size={16} color={colors.textMuted} />
                  <TextInput
                    placeholder="Enter invite code"
                    style={styles.inviteInput}
                    value={inviteCode}
                    onChangeText={setInviteCode}
                    placeholderTextColor={colors.placeholder}
                    autoCapitalize="characters"
                    autoFocus
                  />
                </View>
                <TouchableOpacity
                  style={styles.inviteGoBtn}
                  onPress={handleJoinByCode}
                  activeOpacity={0.85}
                >
                  {isSearchingCode ? (
                    <ShimmerPlaceholder
                      style={{ width: 18, height: 18, borderRadius: 9 }}
                    />
                  ) : (
                    <ArrowRight size={18} color={colors.primaryText} />
                  )}
                </TouchableOpacity>
              </View>
            )}

            {/* Section Header */}
            <View style={styles.listHeader}>
              <AppText type="bold" style={styles.listTitle}>
                FAMILY CHATS
              </AppText>
              <AppText style={styles.listCount}>
                {filteredFamilies.length}
              </AppText>
            </View>

            {/* Grouped Flat Card List */}
            {filteredFamilies.length > 0 ? (
              <View style={styles.chatGroupCard}>
                {filteredFamilies.map((item, index) => {
                  const blocked = isFamilyBlocked(moderation, item._id);
                  const snoozed = !!activeSnooze(
                    moderation,
                    "family",
                    item._id,
                  );
                  const totalUnread = blocked
                    ? 0
                    : unreadByFamily[item._id] || 0;
                  const isLast = index === filteredFamilies.length - 1;
                  const lastItem = lastItemByFamily[item._id];

                  return (
                    <TouchableOpacity
                      key={item?._id || index}
                      style={[
                        styles.chatRow,
                        isLast && { borderBottomWidth: 0 },
                      ]}
                      onPress={() =>
                        router.push({
                          pathname: "/(routers)/family/[id]",
                          params: { id: item._id },
                        })
                      }
                      activeOpacity={0.72}
                    >
                      <FamilyAvatar
                        name={item.familyName}
                        photo={(item as any).familyPhoto}
                        seed={item._id}
                        size={48}
                      />

                      <View style={styles.chatRowBody}>
                        <View style={styles.chatRowTop}>
                          <View style={styles.nameRow}>
                            <AppText
                              type="bold"
                              style={styles.chatRowName}
                              numberOfLines={1}
                            >
                              {item.familyName}
                            </AppText>
                            {snoozed && !blocked && (
                              <BellOff size={13} color={colors.textMuted} />
                            )}
                            {blocked && (
                              <AppText
                                style={{ fontSize: 11, color: colors.danger }}
                              >
                                Blocked
                              </AppText>
                            )}
                          </View>
                          <AppText style={styles.chatRowTime}>
                            {formatPreviewTimestamp(lastItem?.createdAt)}
                          </AppText>
                        </View>

                        <View style={styles.chatRowBottom}>
                          <AppText
                            style={[
                              styles.chatRowPreview,
                              totalUnread > 0 && { color: colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {previewLabelFor(lastItem)}
                          </AppText>

                          {totalUnread > 0 && (
                            <View style={styles.unreadBadge}>
                              <AppText type="bold" style={styles.unreadText}>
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
            ) : (
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}>
                  <Users size={26} color={colors.textMuted} />
                </View>
                <AppText type="bold" style={styles.emptyTitle}>
                  No family circles yet
                </AppText>
                <AppText style={styles.emptyText}>
                  Create a new circle or join one using an invite code.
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

const useStyles = makeThemedStyles((c) => ({
  container: {
    flex: 1,
  },
  skeletonWrapper: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  skeletonHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  // Header
  header: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 24,
    color: c.text,
    letterSpacing: -0.4,
  },
  headerSub: {
    fontSize: 12.5,
    color: c.textMuted,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: "row",
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    justifyContent: "center",
    alignItems: "center",
  },
  iconBtnActive: {
    borderColor: c.primary,
    backgroundColor: c.primarySoft,
  },
  notifBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },

  // Search
  searchWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 42,
    borderWidth: 1,
    borderColor: c.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: c.text,
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 120,
  },

  // 2-Column Action Grid
  actionGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  actionCard: {
    flex: 1,
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: c.border,
  },
  actionCardPrimary: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  actionIconDark: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  actionIconNeutral: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  actionTitlePrimary: {
    fontSize: 14.5,
    color: c.primaryText,
  },
  actionSubPrimary: {
    fontSize: 12,
    color: c.primaryText,
    opacity: 0.75,
    marginTop: 1,
  },
  actionTitle: {
    fontSize: 14.5,
    color: c.text,
  },
  actionSub: {
    fontSize: 12,
    color: c.textMuted,
    marginTop: 1,
  },

  // Collapsible Invite Row
  inviteCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 18,
  },
  inviteInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: c.border,
  },
  inviteInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: c.text,
  },
  inviteGoBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  // List Header
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 4,
    marginTop: 6,
    marginBottom: 8,
  },
  listTitle: {
    fontSize: 11.5,
    color: c.textMuted,
    letterSpacing: 0.8,
  },
  listCount: {
    fontSize: 11.5,
    color: c.textMuted,
  },

  // Grouped Chat Card
  chatGroupCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
    gap: 12,
  },
  chatRowBody: {
    flex: 1,
  },
  chatRowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
    gap: 8,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  chatRowName: {
    fontSize: 15,
    color: c.text,
    flexShrink: 1,
  },
  chatRowTime: {
    fontSize: 11.5,
    color: c.textMuted,
  },
  chatRowBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chatRowPreview: {
    fontSize: 13,
    color: c.textMuted,
    flex: 1,
    marginRight: 8,
  },
  unreadBadge: {
    backgroundColor: c.primary,
    paddingHorizontal: 7,
    height: 20,
    minWidth: 20,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  unreadText: {
    fontSize: 11,
    color: c.primaryText,
  },

  // Empty
  emptyState: {
    alignItems: "center",
    paddingVertical: 52,
    paddingHorizontal: 24,
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    gap: 6,
  },
  emptyIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 15.5,
    color: c.text,
  },
  emptyText: {
    fontSize: 13,
    color: c.textMuted,
    textAlign: "center",
  },
}));
