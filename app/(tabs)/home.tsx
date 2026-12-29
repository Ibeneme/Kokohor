import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ViewToken } from "react-native";
import { loadSeen, isSeen, markSeen, subscribeSeen } from "@/src/services/seenFeed";
import { useReconnectSync } from "@/src/contexts/NetworkProvider";
import {
  Platform,
  View,
  FlatList,
  RefreshControl,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Plus, Search, ListFilter, Users } from "lucide-react-native";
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
import { SearchPanel } from "@/src/components/feed/SearchPanel";
import { addSearchTerm } from "@/src/services/searchHistory";
import { ActivityCard } from "@/src/components/feed/ActivityCard";
import { StoryStatusBar } from "@/src/components/status/StatusBar";
import { HomeCallWidget } from "@/src/components/HomeCallWidget";
import { isFamilyOwner, routeForActivity } from "@/src/utils/familyModules";
import {
  isUserBlocked,
  isFamilyBlocked,
} from "@/src/redux/slices/moderationSlice";
import { RepostPicker } from "@/src/components/feed/RepostPicker";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { Avatar } from "@/src/components/Avatar";
import { useIsDesktop } from "@/src/components/DesktopFrame";
import { InstallBanner } from "@/src/components/InstallGuide";

import { makeThemedStyles } from "@/src/theme/themed";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";

type FeedFilter = "all" | "families" | "media" | "polls";

export default function Home() {
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const isDesktop = useIsDesktop();

  const user = useSelector((state: RootState) => state.user.user);
  const userId = user?._id;
  const families = useSelector((state: RootState) => state.family.families);
  const feedById = useSelector((state: RootState) => state.feed.byId);
  const publicIds = useSelector((state: RootState) => state.feed.publicIds);
  const familyFeedIds = useSelector((state: RootState) => state.feed.familyIds);
  const loading = useSelector((state: RootState) => state.feed.loading);
  const moderation = useSelector((state: RootState) => state.moderation);

  const familyIds = useMemo(() => families.map((f) => f._id), [families]);

  const [refreshing, setRefreshing] = useState(false);
  const [repostTarget, setRepostTarget] = useState<FeedContent | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [showCirclesStrip, setShowCirclesStrip] = useState(false);

  useFeedSocket({ public: true, familyIds });

  useEffect(() => {
    dispatch(getFamilies());
  }, [dispatch]);

  // Refetch the feed and family list when the network returns, so the
  // cached content the user was browsing offline updates in place.
  useReconnectSync("home", () => {
    dispatch(getFamilies());
    dispatch(fetchPublicFeed({ page: 1 }));
    familyIds.forEach((familyId) =>
      dispatch(fetchFamilyFeed({ familyId, page: 1 }))
    );
  });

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

  // Family items seen on screen stop counting (src/services/seenFeed.ts).
  const [seenTick, setSeenTick] = useState(0);
  useEffect(() => {
    if (!userId) return;
    loadSeen(userId);
    return subscribeSeen(() => setSeenTick((t) => t + 1));
  }, [userId]);

  const familyOnlyCount = useMemo(
    () =>
      items.filter((item) => {
        if (item.visibility === "public") return false;
        const authorId =
          typeof item.author === "object" ? item.author?._id : item.author;
        if (authorId && String(authorId) === String(userId)) return false; // your own
        return !isSeen(item._id);
      }).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, userId, seenTick],
  );

  // An item counts as seen once at least half of it has been on screen for
  // a moment, on any tab.
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
    minimumViewTime: 600,
  }).current;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const uid = userIdRef.current;
      if (!uid) return;
      markSeen(
        uid,
        viewableItems
          .filter((v) => v.isViewable && v.item?.visibility !== "public")
          .map((v) => String(v.item?._id || "")),
      );
    },
  ).current;

  const tabbedItems = useMemo(() => {
    if (feedFilter === "families") {
      return items.filter((item) => item.visibility !== "public");
    }
    if (feedFilter === "media") {
      return items.filter(
        (item) => Array.isArray(item.images) && item.images.length > 0,
      );
    }
    if (feedFilter === "polls") {
      return items.filter((item) => item.type === "poll");
    }
    return items;
  }, [items, feedFilter]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Bumped after a term is recorded so the recent list refreshes.
  const [historyToken, setHistoryToken] = useState(0);

  // Persist the term once the user pauses, not on every keystroke — that
  // would fill the history with every prefix they typed on the way.
  useEffect(() => {
    const term = query.trim();
    if (!searchOpen || term.length < 2) return;
    const t = setTimeout(() => {
      addSearchTerm(term, userId).then(() => setHistoryToken((n) => n + 1));
    }, 1200);
    return () => clearTimeout(t);
  }, [query, searchOpen, userId]);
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

  // Wide browser windows search from the top bar, which puts the words in ?q=.
  const { q } = useLocalSearchParams<{ q?: string }>();
  useEffect(() => {
    if (!isDesktop) return;
    setSearchOpen(q !== undefined);
    setQuery(q ?? "");
  }, [q, isDesktop]);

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

  // X/Twitter's home tabs: full-width, label-only, underline on the active one.
  const filterTabs: { key: FeedFilter; label: string; badge?: number }[] = [
    { key: "all", label: "For you" },
    { key: "families", label: "Families", badge: familyOnlyCount },
    { key: "media", label: "Media" },
    { key: "polls", label: "Polls" },
  ];

  const tabRow = (
    <View style={[styles.tabRow, isDesktop && { paddingHorizontal: 0 }]}>
      {filterTabs.map((tab) => {
        const active = feedFilter === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            onPress={() => setFeedFilter(tab.key)}
            style={[styles.tab, active && styles.tabActive]}
            activeOpacity={0.7}
          >
            <View style={styles.tabLabelRow}>
              <AppText
                type={active ? "bold" : "regular"}
                style={[styles.tabText, active && styles.tabTextActive]}
                numberOfLines={1}
              >
                {tab.label}
              </AppText>
              {typeof tab.badge === "number" && tab.badge > 0 && (
                <View style={styles.tabBadge}>
                  <AppText type="bold" style={styles.tabBadgeText}>
                    {tab.badge > 99 ? "99+" : tab.badge}
                  </AppText>
                </View>
              )}
            </View>
            {active && styles.tabUnderline.width ? (
              <View style={styles.tabUnderline} />
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );

  // Wide browser windows: stories, a composer and the tabs scroll with the posts.
  // Recent searches and trends take their place while the search is empty.
  const desktopHeader = searchOpen ? (
    <SearchPanel
      userId={userId}
      reloadToken={historyToken}
      onPickTerm={(term) => router.setParams({ q: term })}
    />
  ) : (
    <View style={styles.desktopHeader}>
      <StoryStatusBar currentUserId={userId} tiles />
      <TouchableOpacity
        style={styles.composer}
        activeOpacity={0.8}
        onPress={() => router.push("/family/create-post")}
        accessibilityLabel="Create post"
      >
        <Avatar
          profilePicture={user?.profilePicture}
          avatarConfig={(user as any)?.avatarConfig}
          size={40}
        />
        <AppText style={styles.composerText} numberOfLines={1}>
          {`What's new${user?.firstName ? `, ${user.firstName}` : ""}?`}
        </AppText>
        <View style={styles.composerBtn}>
          <Plus size={16} color={colors.primaryText} />
          <AppText type="bold" style={{ color: colors.primaryText }}>
            Post It!
          </AppText>
        </View>
      </TouchableOpacity>
      {tabRow}
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      {isDesktop ? null : searchOpen ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onClose={closeSearch}
          placeholder="Search posts, people, families"
        />
      ) : (
        <View style={styles.headerBlock}>
          {/* Top bar: your avatar · brand · search — the X home header */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => router.push("/(tabs)/profile")}
              activeOpacity={0.75}
              accessibilityLabel="Your profile"
            >
              <Avatar
                profilePicture={user?.profilePicture}
                avatarConfig={(user as any)?.avatarConfig}
                size={32}
              />
            </TouchableOpacity>

            <AppText type="bold" style={styles.brand}>
              Kokohor
            </AppText>

            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => setShowCirclesStrip((v) => !v)}
                style={[
                  styles.headerIconBtn,
                  showCirclesStrip && styles.headerIconBtnActive,
                ]}
                accessibilityLabel="Toggle circles strip"
                activeOpacity={0.7}
              >
                <ListFilter size={19} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSearchOpen(true)}
                style={styles.headerIconBtn}
                accessibilityLabel="Search Home"
                activeOpacity={0.7}
              >
                <Search size={19} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Optional collapsible family quick-jump strip */}
          {showCirclesStrip && families.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.circlesStrip}
            >
              {families.slice(0, 10).map((f) => (
                <TouchableOpacity
                  key={f._id}
                  style={styles.circleChip}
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
                    style={styles.circleChipText}
                    numberOfLines={1}
                  >
                    {f.familyName}
                  </AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {tabRow}
        </View>
      )}

      <HomeCallWidget />

      {/* Search screen with nothing typed yet: recent searches + Trends.
          Trends appear here and nowhere else in the app. */}
      {searchOpen && !searching && !isDesktop ? (
        <SearchPanel
          userId={userId}
          reloadToken={historyToken}
          onPickTerm={(term) => setQuery(term)}
        />
      ) : loading && items.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <KeyboardAvoider>
          <FlatList
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            data={visibleItems}
            ListHeaderComponent={searching ? null : isDesktop ? desktopHeader : <InstallBanner />}
            viewabilityConfig={viewabilityConfig}
            onViewableItemsChanged={onViewableItemsChanged}
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrap}>
                  <Users size={24} color={colors.textMuted} />
                </View>
                <AppText type="bold" style={styles.emptyTitle}>
                  {searching ? "No matching posts" : "Nothing here yet"}
                </AppText>
                <AppText style={styles.emptyText}>
                  {searching
                    ? `Nothing matches "${query.trim()}".`
                    : "Posts, photos, polls, and updates from your circles will appear here."}
                </AppText>
              </View>
            }
            keyExtractor={(item) => item._id}
            renderItem={({ item }) =>
              /* FeedCard is already a full X-style row (avatar column, name ·
                 time, text, media, actions) with its own padding and hairline
                 divider — so it's rendered bare here. No extra rail, card or
                 border, which is what makes the timeline read like X. */
              item.type === "activity" ? (
                <View style={styles.activityRow}>
                  <ActivityCard
                    content={item}
                    currentUserId={userId}
                    onOpen={openActivity}
                  />
                </View>
              ) : (
                // Light: the card brings its own margins (white rounded card
                // on the grey canvas). Browsers: the card's own padding is enough.
                <View style={isDark && Platform.OS !== "web" ? { padding: 14 } : null}>
                  <FeedCard
                    content={item}
                    currentUserId={userId}
                    onReact={handleReact}
                    onAddComment={handleAddComment}
                    onRepost={setRepostTarget}
                    onVotePoll={handleVotePoll}
                  />
                </View>
              )
            }
            contentContainerStyle={[styles.listContent, isDesktop && styles.listDesktop]}
            showsVerticalScrollIndicator={false}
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

      {/* Floating compose button (X's post FAB) */}
      {!isDesktop && (
        <TouchableOpacity
          style={styles.fab}
          activeOpacity={0.85}
          onPress={() => router.push("/family/create-post")}
          accessibilityLabel="Create post"
        >
          <Plus size={26} color={colors.primaryText} />
        </TouchableOpacity>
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

const useStyles = makeThemedStyles((c, isDark) => ({
  container: {
    flex: 1,
  },

  // ---- Header ----
  headerBlock: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
  },
  brand: {
    fontSize: 19,
    color: c.primary,
    letterSpacing: -0.3,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIconBtnActive: {
    backgroundColor: c.primarySoft,
  },

  // ---- Underlined tabs ----
  // Light: white pill chips, the active one outlined in charcoal.
  // Dark: full-width labels with a yellow underline.
  tabRow: isDark
    ? { flexDirection: "row", alignItems: "stretch" }
    : {
        flexDirection: "row",
        alignItems: "stretch",
        gap: 8,
        paddingHorizontal: 12,
        paddingTop: 2,
        paddingBottom: 10,
      },
  tab: isDark
    ? {
        flex: 1,
        alignItems: "center",
        justifyContent: "flex-end",
        paddingTop: 4,
        paddingBottom: 13,
      }
    : {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: 9,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: "transparent",
        backgroundColor: c.card,
      },
  tabActive: isDark ? {} : { borderColor: c.text },
  tabLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 4,
  },
  tabText: {
    fontSize: 14.5,
    color: c.textMuted,
  },
  tabTextActive: {
    color: c.text,
  },
  tabBadge: {
    backgroundColor: c.danger,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBadgeText: {
    fontSize: 10,
    color: "#FFFFFF",
  },
  tabUnderline: {
    position: "absolute",
    bottom: 0,
    height: 3.5,
    width: isDark ? 52 : 0,
    borderRadius: 2,
    backgroundColor: c.primary,
  },

  // ---- Circles strip ----
  circlesStrip: {
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  circleChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 5,
    paddingRight: 11,
    paddingVertical: 5,
    borderRadius: 18,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    maxWidth: 155,
  },
  circleChipText: {
    fontSize: 12,
    color: c.text,
  },

  // ---- Timeline ----
  listContent: {
    paddingBottom: 120,
  },
  listDesktop: { paddingTop: 24, paddingBottom: 40 },
  desktopHeader: { gap: 18, marginBottom: 6, marginHorizontal: 8 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  composerText: { flex: 1, fontSize: 15, color: c.placeholder },
  composerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: c.primary,
  },
  activityRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
    backgroundColor: c.background,
  },

  // ---- Compose FAB ----
  fab: {
    position: "absolute",
    right: 18,
    bottom: 96,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 6,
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
    alignItems: "center",
  },
  emptyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.surface,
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
    fontSize: 13.5,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 19,
  },
}));
