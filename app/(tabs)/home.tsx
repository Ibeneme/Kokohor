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
            <View className="flex-row items-center gap-[5px] px-1">
              <AppText
                type={active ? "bold" : "regular"}
                className={`text-[14.5px] ${active ? "text-text" : "text-text-muted"}`}
                numberOfLines={1}
              >
                {tab.label}
              </AppText>
              {typeof tab.badge === "number" && tab.badge > 0 && (
                <View className="bg-danger min-w-[17px] h-[17px] rounded-[8.5px] px-1 items-center justify-center">
                  <AppText type="bold" className="text-[10px] text-white">
                    {tab.badge > 99 ? "99+" : tab.badge}
                  </AppText>
                </View>
              )}
            </View>
            {active && styles.tabUnderline.width ? (
              <View className="absolute bottom-0 h-[3.5px] rounded-[2px] bg-primary" style={styles.tabUnderline} />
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
    <View className="gap-4.5 mb-1.5 mx-2">
      <StoryStatusBar currentUserId={userId} tiles />
      <TouchableOpacity
        className="flex-row items-center gap-3.5 p-3 rounded-[14px] border border-border bg-card"
        activeOpacity={0.8}
        onPress={() => router.push("/family/create-post")}
        accessibilityLabel="Create post"
      >
        <Avatar
          profilePicture={user?.profilePicture}
          avatarConfig={(user as any)?.avatarConfig}
          size={40}
        />
        <AppText className="flex-1 text-[15px] text-placeholder" numberOfLines={1}>
          {`What's new${user?.firstName ? `, ${user.firstName}` : ""}?`}
        </AppText>
        <View className="flex-row items-center gap-[7px] h-10 px-4 rounded-[10px] bg-primary">
          <Plus size={16} color={colors.primaryText} />
          <AppText type="bold" className="text-primary-text">
            Post It!
          </AppText>
        </View>
      </TouchableOpacity>
      {tabRow}
    </View>
  );

  return (
    <SafeAreaView
      className="flex-1 bg-background"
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
        <View className="border-b-border" style={styles.headerBlock}>
          {/* Top bar: your avatar · brand · search — the X home header */}
          <View className="flex-row items-center justify-between px-4 pt-1.5 pb-2.5">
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

            <AppText type="bold" className="text-[19px] text-primary tracking-[-0.3px]">
              Kokohor
            </AppText>

            <View className="flex-row items-center gap-0.5">
              <TouchableOpacity
                onPress={() => setShowCirclesStrip((v) => !v)}
                className={`w-8.5 h-8.5 rounded-[17px] items-center justify-center ${showCirclesStrip ? "bg-primary-soft" : ""}`}
                accessibilityLabel="Toggle circles strip"
                activeOpacity={0.7}
              >
                <ListFilter size={19} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSearchOpen(true)}
                className="w-8.5 h-8.5 rounded-[17px] items-center justify-center"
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
              contentContainerClassName="gap-2 px-4 pb-2.5"
            >
              {families.slice(0, 10).map((f) => (
                <TouchableOpacity
                  key={f._id}
                  className="flex-row items-center gap-1.5 pl-[5px] pr-[11px] py-[5px] rounded-[18px] bg-surface border border-border max-w-[155px]"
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
                    className="text-[12px] text-text"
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
        <View className="flex-1 items-center justify-center px-8">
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
              <View className="mx-4 mt-10 p-7 items-center">
                <View className="w-12 h-12 rounded-[24px] bg-surface border border-border items-center justify-center mb-3">
                  <Users size={24} color={colors.textMuted} />
                </View>
                <AppText type="bold" className="text-[16px] text-text mb-1">
                  {searching ? "No matching posts" : "Nothing here yet"}
                </AppText>
                <AppText className="text-[13.5px] text-text-muted text-center leading-[19px]">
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
                <View className="px-3.5 py-3 border-b-border bg-background" style={styles.activityRow}>
                  <ActivityCard
                    content={item}
                    currentUserId={userId}
                    onOpen={openActivity}
                  />
                </View>
              ) : (
                // Light: the card brings its own margins (white rounded card
                // on the grey canvas). Browsers: the card's own padding is enough.
                <View className={`${(isDark && Platform.OS !== "web") ? "p-3.5" : ""}`}>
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
            contentContainerClassName={`${isDesktop ? "pb-10" : "pb-30"} ${isDesktop ? "pt-6" : ""}`}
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
          className="absolute right-4.5 bottom-24 w-13.5 h-13.5 rounded-[27px] bg-primary items-center justify-center"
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

  // ---- Header ----
  headerBlock: { borderBottomWidth: StyleSheet.hairlineWidth },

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
  tabUnderline: {
    position: "absolute",
    bottom: 0,
    height: 3.5,
    width: isDark ? 52 : 0,
    borderRadius: 2,
    backgroundColor: c.primary,
  },

  activityRow: { borderBottomWidth: StyleSheet.hairlineWidth },

  // ---- Compose FAB ----
  fab: { shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 6 },

}));
