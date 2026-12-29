import { fullName } from "@/src/utils/personName";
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
  StickyNote,
  ChevronRight,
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
      className="bg-border overflow-hidden"
      style={[style, { opacity }]}
    />
  );
};

const HomeSkeletonLoader = () => {
  return (
    <View className="flex-1 px-4 pt-3">
      <View className="flex-row justify-between items-center">
        <ShimmerPlaceholder
          style={{ width: 130, height: 24, borderRadius: 6 }}
        />
        <View className="flex-row gap-2">
          <ShimmerPlaceholder
            style={{ width: 36, height: 36, borderRadius: 12 }}
          />
          <ShimmerPlaceholder
            style={{ width: 36, height: 36, borderRadius: 12 }}
          />
        </View>
      </View>

      <View className="gap-2.5 mt-4 mb-3.5">
        <ShimmerPlaceholder
          style={{ width: "100%", height: 68, borderRadius: 16 }}
        />
        <ShimmerPlaceholder
          style={{ width: "100%", height: 68, borderRadius: 16 }}
        />
      </View>

      <ShimmerPlaceholder
        style={{
          width: "100%",
          height: 74,
          borderRadius: 16,
          marginBottom: 20,
        }}
      />

      <View className="gap-2.5">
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
        ? fullName(content.author, "")
        : undefined;
    const what = content.title ? `: ${content.title}` : "";
    return `${who || "Someone"} posted an update${what}`;
  }
  const author =
    typeof content.author === "object" ? fullName(content.author, "") : undefined;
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
        className="flex-1 bg-background"
      >
        <HomeSkeletonLoader />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      className="flex-1 bg-background"
    >
      <Animated.View className="flex-1" style={{ opacity: fadeAnim }}>
        {/* Minimalist Header */}
        <View className="px-4.5 pt-2.5 pb-3 flex-row justify-between items-center">
          <View>
            <AppText type="bold" className="text-[24px] text-text tracking-[-0.4px]">
              Circles
            </AppText>
            <AppText className="text-[12.5px] text-text-muted mt-px">
              Welcome back, {user?.firstName || "friend"}
            </AppText>
          </View>

          <View className="flex-row gap-2">
            <TouchableOpacity
              className={`w-9 h-9 rounded-[12px] border justify-center items-center ${searchOpen ? "bg-primary-soft border-primary" : "bg-card border-border"}`}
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
              className="w-9 h-9 rounded-[12px] bg-card border border-border justify-center items-center"
              onPress={() => router.push("/(tabs)/notifications")}
              activeOpacity={0.75}
            >
              <Bell size={18} color={colors.text} />
              {globalNotificationsCount > 0 && (
                <View
                  className="absolute top-2 right-2 w-[7px] h-[7px] rounded-[3.5px] bg-danger"
                />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Expandable Search */}
        {searchOpen && (
          <View className="px-4 pb-2.5">
            <View className="flex-row items-center bg-card rounded-[12px] px-3.5 h-10.5 border border-border">
              <Search size={16} color={colors.textMuted} />
              <TextInput
                placeholder="Search family circles..."
                className="flex-1 ml-2 text-[14px] text-text"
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
            contentContainerClassName="px-4 pt-1 pb-30"
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
          >
            {/* Stacked Circle Actions Layout */}
            <View className="gap-2.5 mb-3.5">
              <TouchableOpacity
                className="flex-row items-center bg-primary rounded-[16px] p-3.5 gap-3"
                onPress={() => router.push("/(routers)/family/CreateFamily")}
                activeOpacity={0.84}
              >
                <View className="w-9.5 h-9.5 rounded-[12px] bg-[rgba(0,0,0,0.14)] items-center justify-center">
                  <Plus size={18} color={colors.primaryText} />
                </View>
                <View className="flex-1">
                  <AppText type="bold" className="text-[15px] text-primary-text">
                    Create Circle
                  </AppText>
                  <AppText className="text-[12px] text-primary-text opacity-80 mt-px">
                    Start a private space for your family
                  </AppText>
                </View>
                <ChevronRight size={18} color={colors.primaryText} />
              </TouchableOpacity>

              <View
                className={`bg-card rounded-[16px] border overflow-hidden ${inviteOpen ? "border-primary" : "border-border"}`}
              >
                <TouchableOpacity
                  className="flex-row items-center p-3.5 gap-3"
                  onPress={() => setInviteOpen((v) => !v)}
                  activeOpacity={0.8}
                >
                  <View className="w-9.5 h-9.5 rounded-[12px] bg-background border border-border items-center justify-center">
                    <Hash size={17} color={colors.text} />
                  </View>
                  <View className="flex-1">
                    <AppText type="bold" className="text-[15px] text-text">
                      Join Circle by Code
                    </AppText>
                    <AppText className="text-[12px] text-text-muted mt-px">
                      Enter an invite code to connect immediately
                    </AppText>
                  </View>
                  <ChevronRight
                    size={18}
                    color={colors.textMuted}
                    style={
                      inviteOpen
                        ? { transform: [{ rotate: "90deg" }] }
                        : undefined
                    }
                  />
                </TouchableOpacity>

                {inviteOpen && (
                  <View className="flex-row items-center gap-2 px-3.5 pb-3.5 pt-1 border-t-border" style={styles.inviteInlineBar}>
                    <TextInput
                      placeholder="Paste or type invite code"
                      className="flex-1 bg-background rounded-[12px] px-3 h-10.5 text-[14px] text-text border border-border"
                      value={inviteCode}
                      onChangeText={setInviteCode}
                      placeholderTextColor={colors.placeholder}
                      autoCapitalize="characters"
                      autoFocus
                    />
                    <TouchableOpacity
                      className="flex-row items-center gap-1 h-10.5 px-3.5 rounded-[12px] bg-primary"
                      onPress={handleJoinByCode}
                      activeOpacity={0.85}
                    >
                      {isSearchingCode ? (
                        <ShimmerPlaceholder
                          style={{ width: 18, height: 18, borderRadius: 9 }}
                        />
                      ) : (
                        <>
                          <AppText type="bold" className="text-[13px] text-primary-text">
                            Join
                          </AppText>
                          <ArrowRight size={16} color={colors.primaryText} />
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>

            {/* Personal Notes Navigation Card */}
            <TouchableOpacity
              className="flex-row items-center bg-card rounded-[16px] p-3.5 mb-3.5 border border-border gap-3"
              onPress={() => router.push("/(routers)/family/notes")}
              activeOpacity={0.8}
            >
              <View className="w-10 h-10 rounded-[12px] bg-primary-soft items-center justify-center">
                <StickyNote size={20} color={colors.primary} />
              </View>

              <View className="flex-1">
                <AppText type="bold" className="text-[14.5px] text-text">
                  Personal Notes
                </AppText>
                <AppText className="text-[12px] text-text-muted leading-[16px] mt-0.5" numberOfLines={2}>
                  Private drafts & thoughts auto-saved to your server
                </AppText>
              </View>

              <View className="flex-row items-center bg-primary px-[11px] py-[7px] rounded-[10px] gap-0.5">
                <AppText type="bold" className="text-[12px] text-primary-text">
                  Write Note
                </AppText>
                <ChevronRight size={15} color={colors.primaryText} />
              </View>
            </TouchableOpacity>

            {/* Section Header */}
            <View className="flex-row justify-between items-center px-1 mt-1 mb-2">
              <AppText type="bold" className="text-[11.5px] text-text-muted tracking-[0.8px]">
                FAMILY CHATS
              </AppText>
              <AppText className="text-[11.5px] text-text-muted">
                {filteredFamilies.length}
              </AppText>
            </View>

            {/* Grouped Flat Card List */}
            {filteredFamilies.length > 0 ? (
              <View className="bg-card rounded-[18px] border border-border overflow-hidden">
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
                      className="flex-row items-center py-[13px] px-3.5 border-b-border gap-3"
                      style={[styles.chatRow, isLast && { borderBottomWidth: 0 }]}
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

                      <View className="flex-1">
                        <View className="flex-row items-center justify-between mb-[3px] gap-2">
                          <View className="flex-row items-center gap-1.5 flex-1">
                            <AppText
                              type="bold"
                              className="text-[15px] text-text shrink"
                              numberOfLines={1}
                            >
                              {item.familyName}
                            </AppText>
                            {snoozed && !blocked && (
                              <BellOff size={13} color={colors.textMuted} />
                            )}
                            {blocked && (
                              <AppText
                                className="text-[11px] text-danger"
                              >
                                Blocked
                              </AppText>
                            )}
                          </View>
                          <AppText className="text-[11.5px] text-text-muted">
                            {formatPreviewTimestamp(lastItem?.createdAt)}
                          </AppText>
                        </View>

                        <View className="flex-row items-center justify-between">
                          <AppText
                            className={`text-[13px] flex-1 mr-2 ${totalUnread > 0 ? "text-text" : "text-text-muted"}`}
                            numberOfLines={1}
                          >
                            {previewLabelFor(lastItem)}
                          </AppText>

                          {totalUnread > 0 && (
                            <View className="bg-primary px-[7px] h-5 min-w-5 rounded-[10px] justify-center items-center">
                              <AppText type="bold" className="text-[11px] text-primary-text">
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
              <View className="items-center py-13 px-6 bg-card rounded-[18px] border border-border gap-1.5">
                <View className="w-13.5 h-13.5 rounded-[27px] bg-background border border-border items-center justify-center mb-1.5">
                  <Users size={26} color={colors.textMuted} />
                </View>
                <AppText type="bold" className="text-[15.5px] text-text">
                  No family circles yet
                </AppText>
                <AppText className="text-[13px] text-text-muted text-center">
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

  inviteInlineBar: { borderTopWidth: StyleSheet.hairlineWidth },

  chatRow: { borderBottomWidth: StyleSheet.hairlineWidth },

}));
