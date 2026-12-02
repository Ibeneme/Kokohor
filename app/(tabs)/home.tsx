import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  FlatList,
  RefreshControl,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Plus, Search, PenSquare, Users } from "lucide-react-native";
import { SearchBar } from "@/src/components/SearchBar";
import { AppText } from "@/src/ui/AppText";
import {
  feedContentSearchText,
  matchesQuery,
  normalizeSearch,
} from "@/src/utils/searchText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import {
  fetchPublicFeed,
  fetchFamilyFeed,
  toggleFeedReaction,
  addFeedComment,
  repostContent,
  votePoll,
  FeedContent,
  ReactionType,
} from "@/src/redux/slices/feedSlice";
import { getFamilies } from "@/src/redux/slices/familySlice";
import { FeedCard } from "@/src/components/feed/FeedCard";
import { ActivityCard } from "@/src/components/feed/ActivityCard";
import { HomeCallWidget } from "@/src/components/HomeCallWidget";
import { isFamilyOwner, routeForActivity } from "@/src/utils/familyModules";
import {
  isUserBlocked,
  isFamilyBlocked,
} from "@/src/redux/slices/moderationSlice";
import { RepostPicker } from "@/src/components/feed/RepostPicker";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";

import { makeThemedStyles } from "@/src/theme/themed";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";

export default function Home() {
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { colors } = useTheme();

  const userId = useSelector((state: RootState) => state.user.user?._id);
  const families = useSelector((state: RootState) => state.family.families);
  const feedById = useSelector((state: RootState) => state.feed.byId);
  const publicIds = useSelector((state: RootState) => state.feed.publicIds);
  const familyFeedIds = useSelector((state: RootState) => state.feed.familyIds);
  const loading = useSelector((state: RootState) => state.feed.loading);
  const moderation = useSelector((state: RootState) => state.moderation);

  const familyIds = useMemo(() => families.map((f) => f._id), [families]);

  const [refreshing, setRefreshing] = useState(false);
  const [repostTarget, setRepostTarget] = useState<FeedContent | null>(null);

  useFeedSocket({ public: true, familyIds });

  useEffect(() => {
    dispatch(getFamilies());
  }, [dispatch]);

  useEffect(() => {
    dispatch(fetchPublicFeed({ page: 1 }));
  }, [dispatch]);

  useEffect(() => {
    familyIds.forEach((familyId) => {
      dispatch(fetchFamilyFeed({ familyId, page: 1 }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, familyIds.join(",")]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        dispatch(fetchPublicFeed({ page: 1 }))
          .unwrap()
          .catch(() => {}),
        ...familyIds.map((familyId) =>
          dispatch(fetchFamilyFeed({ familyId, page: 1 }))
            .unwrap()
            .catch(() => {}),
        ),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [dispatch, familyIds]);

  const items = useMemo(() => {
    const ids = new Set<string>(publicIds);
    familyIds.forEach((familyId) => {
      (familyFeedIds[familyId] || []).forEach((id) => ids.add(id));
    });
    const list = (
      [...ids].map((id) => feedById[id]).filter(Boolean) as FeedContent[]
    ).filter((item) => {
      if (item.type === "message" || item.type === "group_call") return false;
      const authorId =
        typeof item.author === "object" ? item.author?._id : item.author;
      if (isUserBlocked(moderation, authorId)) return false;
      if (isFamilyBlocked(moderation, String(item.family))) return false;
      return true;
    });
    return list.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [publicIds, familyFeedIds, familyIds, feedById, moderation]);

  const [feedTab, setFeedTab] = useState<"following" | "families">("following");
  const tabbedItems = useMemo(() => {
    if (feedTab === "following") return items;
    return items.filter((item) => item.visibility !== "public");
  }, [items, feedTab]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const familyNameById = useMemo(() => {
    const map: Record<string, string> = {};
    (families || []).forEach((f: any) => {
      if (f?._id) map[String(f._id)] = f.familyName || "";
    });
    return map;
  }, [families]);

  const searching = searchOpen && normalizeSearch(query).length > 0;
  const visibleItems = useMemo(() => {
    if (!searching) return tabbedItems;
    return tabbedItems.filter((item) =>
      matchesQuery(
        feedContentSearchText(item, [familyNameById[String(item.family)]]),
        query,
      ),
    );
  }, [tabbedItems, searching, query, familyNameById]);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery("");
  }, []);

  const handleReact = useCallback(
    (contentId: string, type: ReactionType) => {
      if (!userId) return;
      dispatch(toggleFeedReaction({ contentId, type, userId }));
    },
    [dispatch, userId],
  );

  const handleAddComment = useCallback(
    (
      contentId: string,
      text: string,
      opts?: { parent?: string | null; mentions?: string[] },
    ) => {
      dispatch(
        addFeedComment({
          contentId,
          text,
          parent: opts?.parent,
          mentions: opts?.mentions,
        }),
      );
    },
    [dispatch],
  );

  const handleRepostPick = useCallback(
    (familyId: string) => {
      if (repostTarget) {
        dispatch(
          repostContent({
            id: repostTarget._id,
            family: familyId,
            visibility: "family",
          }),
        );
      }
      setRepostTarget(null);
    },
    [dispatch, repostTarget],
  );

  const handleVotePoll = useCallback(
    (contentId: string, optionIndex: number) => {
      dispatch(votePoll({ id: contentId, optionIndex }));
    },
    [dispatch],
  );

  const openActivity = useCallback(
    (content: FeedContent) => {
      const family = families.find((f) => f._id === content.family);
      if (!family) return;
      const href = routeForActivity(
        content.meta,
        family,
        isFamilyOwner(family, userId),
        userId,
      );
      if (href) router.push(href);
    },
    [families, userId, router],
  );

  const renderFeedHeader = () => (
    <View style={styles.feedTopBlock}>
      {/* Inline Quick Compose Bar */}
      <TouchableOpacity
        style={styles.composeBar}
        activeOpacity={0.78}
        onPress={() => router.push("/family/create-post")}
      >
        <View style={styles.composeIcon}>
          <PenSquare size={16} color="#1A1A1A" />
        </View>
        <AppText style={styles.composePlaceholder}>
          Share an update with your circles...
        </AppText>
      </TouchableOpacity>

      {/* Horizontal Family Quick-Jump Strip */}
      {families.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.familyChipRow}
        >
          {families.slice(0, 8).map((f) => (
            <TouchableOpacity
              key={f._id}
              style={styles.familyChip}
              activeOpacity={0.75}
              onPress={() =>
                router.push({
                  pathname: "/(routers)/family/[id]",
                  params: { id: f._id },
                })
              }
            >
              <FamilyAvatar
                name={f.familyName}
                photo={(f as any).familyPhoto}
                seed={f._id}
                size={22}
              />
              <AppText
                type="bold"
                style={styles.familyChipText}
                numberOfLines={1}
              >
                {f.familyName}
              </AppText>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      {searchOpen ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onClose={closeSearch}
          placeholder="Search posts, people, families"
        />
      ) : (
        <View style={styles.headerWrap}>
          <View style={styles.headerRow}>
            <AppText
              type="bold"
              style={styles.brandText}
              accessibilityLabel="Kokohor"
            >
              Kokohor
            </AppText>

            <View style={styles.headerBtns}>
              <TouchableOpacity
                onPress={() => setSearchOpen(true)}
                style={styles.iconBtn}
                accessibilityLabel="Search Home"
                activeOpacity={0.8}
              >
                <Search size={18} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push("/family/create-post")}
                style={[styles.iconBtn, styles.iconBtnPrimary]}
                accessibilityLabel="Create post"
                activeOpacity={0.85}
              >
                <Plus size={19} color={colors.primaryText} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Flat Pill Switcher */}
          <View style={styles.pillRow}>
            {(["following", "families"] as const).map((tab) => {
              const active = feedTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => setFeedTab(tab)}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  activeOpacity={0.78}
                >
                  <AppText
                    type="bold"
                    style={[
                      styles.tabPillText,
                      active && styles.tabPillTextActive,
                    ]}
                  >
                    {tab === "following" ? "Following" : "Families Only"}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      <HomeCallWidget />

      {loading && items.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <KeyboardAvoider>
          <FlatList
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            data={visibleItems}
            ListHeaderComponent={!searching ? renderFeedHeader : null}
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrap}>
                  <Users size={26} color={colors.textMuted} />
                </View>
                <AppText type="bold" style={styles.emptyTitle}>
                  {searching ? "No matching posts" : "Your feed is quiet"}
                </AppText>
                <AppText style={styles.emptyText}>
                  {searching
                    ? `No posts match "${query.trim()}".`
                    : "Posts, polls, and updates from your families will appear here."}
                </AppText>
              </View>
            }
            keyExtractor={(item) => item._id}
            renderItem={({ item }) =>
              item.type === "activity" ? (
                <View style={styles.activityWrap}>
                  <ActivityCard
                    content={item}
                    currentUserId={userId}
                    onOpen={openActivity}
                  />
                </View>
              ) : (
                <FeedCard
                  content={item}
                  currentUserId={userId}
                  onReact={handleReact}
                  onAddComment={handleAddComment}
                  onRepost={setRepostTarget}
                  onVotePoll={handleVotePoll}
                />
              )
            }
            contentContainerStyle={{ paddingBottom: 140 }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
          />
        </KeyboardAvoider>
      )}

      <RepostPicker
        visible={!!repostTarget}
        families={families}
        onSelect={handleRepostPick}
        onClose={() => setRepostTarget(null)}
      />
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: {
    flex: 1,
  },
  headerWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  brandText: {
    fontSize: 24,
    color: "#ffd000",
    letterSpacing: -0.4,
  },
  headerBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnPrimary: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  pillRow: {
    flexDirection: "row",
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
  },
  tabPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  tabPillText: {
    fontSize: 13,
    color: c.textMuted,
  },
  tabPillTextActive: {
    color: c.primaryText,
  },

  feedTopBlock: {
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  composeBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    gap: 10,
  },
  composeIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  composePlaceholder: {
    fontSize: 13.5,
    color: c.textMuted,
  },
  familyChipRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
    gap: 8,
  },
  familyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 5,
    paddingRight: 11,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    maxWidth: 160,
  },
  familyChipText: {
    fontSize: 12,
    color: c.text,
  },

  activityWrap: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  emptyCard: {
    marginHorizontal: 16,
    marginTop: 40,
    padding: 28,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    color: c.text,
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 13,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 18,
  },
}));
