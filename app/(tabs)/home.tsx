import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, FlatList, RefreshControl, StyleSheet, Text, ActivityIndicator, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Plus, Search } from "lucide-react-native";
import { SearchBar } from "@/src/components/SearchBar";
import { feedContentSearchText, matchesQuery, normalizeSearch } from "@/src/utils/searchText";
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
import { isUserBlocked, isFamilyBlocked } from "@/src/redux/slices/moderationSlice";
import { RepostPicker } from "@/src/components/feed/RepostPicker";

import { makeThemedStyles } from "@/src/theme/themed";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
export default function Home() {
  const styles = useStyles();

  const dispatch = useDispatch<AppDispatch>();
  const router = useRouter();
  const { colors, typeStyle } = useTheme();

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

  // Real-time: public room + every family the user belongs to, combined
  // into one Home feed (see src/hooks/useFeedSocket.ts).
  useFeedSocket({ public: true, familyIds });

  const loadFeed = useCallback(() => {
    dispatch(fetchPublicFeed({ page: 1 }));
    familyIds.forEach((familyId) => {
      dispatch(fetchFamilyFeed({ familyId, page: 1 }));
    });
  }, [dispatch, familyIds]);

  // Families aren't known until getFamilies() resolves (also dispatched by
  // app/(tabs)/_layout.tsx on every tab focus), so re-run once the list is
  // populated rather than only on mount.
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
        dispatch(fetchPublicFeed({ page: 1 })).unwrap().catch(() => {}),
        ...familyIds.map((familyId) =>
          dispatch(fetchFamilyFeed({ familyId, page: 1 })).unwrap().catch(() => {})
        ),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [dispatch, familyIds]);

  // Combine public + every joined family feed into one deduped, newest-first
  // list — an item visible to more than one room (e.g. family_group) only
  // ever appears once since we're deduping by id, not by room.
  const items = useMemo(() => {
    const ids = new Set<string>(publicIds);
    familyIds.forEach((familyId) => {
      (familyFeedIds[familyId] || []).forEach((id) => ids.add(id));
    });
    // Chat-only items: plain messages and call logs live in each family's
    // chat, not the Home feed.
    // Blocked people / blocked families are hidden from Home.
    const list = ([...ids].map((id) => feedById[id]).filter(Boolean) as FeedContent[]).filter((item) => {
      if (item.type === "group_call") return false;
      const authorId = typeof item.author === "object" ? item.author?._id : item.author;
      if (isUserBlocked(moderation, authorId)) return false;
      if (isFamilyBlocked(moderation, String(item.family))) return false;
      return true;
    });
    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [publicIds, familyFeedIds, familyIds, feedById, moderation]);

  // ---- Search (filters the loaded Home feed) ----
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
    if (!searching) return items;
    return items.filter((item) =>
      matchesQuery(
        feedContentSearchText(item, [familyNameById[String(item.family)]]),
        query
      )
    );
  }, [items, searching, query, familyNameById]);
  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setQuery("");
  }, []);

  const handleReact = useCallback(
    (contentId: string, type: ReactionType) => {
      if (!userId) return;
      dispatch(toggleFeedReaction({ contentId, type, userId }));
    },
    [dispatch, userId]
  );

  const handleAddComment = useCallback(
    (contentId: string, text: string) => {
      dispatch(addFeedComment({ contentId, text }));
    },
    [dispatch]
  );

  const handleRepostPick = useCallback(
    (familyId: string) => {
      if (repostTarget) {
        dispatch(repostContent({ id: repostTarget._id, family: familyId, visibility: "family" }));
      }
      setRepostTarget(null);
    },
    [dispatch, repostTarget]
  );

  const handleVotePoll = useCallback(
    (contentId: string, optionIndex: number) => {
      dispatch(votePoll({ id: contentId, optionIndex }));
    },
    [dispatch]
  );

  const openActivity = useCallback(
    (content: FeedContent) => {
      const family = families.find((f) => f._id === content.family);
      if (!family) return;
      const href = routeForActivity(content.meta, family, isFamilyOwner(family, userId), userId);
      if (href) router.push(href);
    },
    [families, userId, router]
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={["top"]}>
      {/* X-style compact header */}
      {searchOpen ? (
        <SearchBar
          value={query}
          onChangeText={setQuery}
          onClose={closeSearch}
          placeholder="Search posts, people, families"
        />
      ) : (
        <View style={[styles.headerRow, styles.headerFlex, { borderBottomColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[typeStyle.h1, { color: colors.text }]}>Home</Text>
            <Text style={[typeStyle.caption, { color: colors.textMuted }]}>
              Public posts and your families
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setSearchOpen(true)}
            style={[styles.searchBtn, { backgroundColor: colors.card }]}
            accessibilityLabel="Search Home"
            activeOpacity={0.8}
          >
            <Search size={20} color={colors.text} />
          </TouchableOpacity>
        </View>
      )}

      {/* Ongoing call (1-1 or group) — compact bar, nothing when idle */}
      <HomeCallWidget />

      {loading && items.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.centered}>
          <Text style={[typeStyle.body, { color: colors.textMuted }]}>
            Nothing here yet — once you or your families post something, it shows up here instantly.
          </Text>
        </View>
      ) : (
        <KeyboardAvoider>
        <FlatList
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={visibleItems}
          ListEmptyComponent={
            searching ? (
              <View style={styles.centered}>
                <Text style={[typeStyle.body, { color: colors.textMuted, textAlign: "center", marginTop: 40 }]}>
                  No posts match “{query.trim()}”.
                </Text>
              </View>
            ) : null
          }
          keyExtractor={(item) => item._id}
          renderItem={({ item }) =>
            item.type === "activity" ? (
              <View style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                <ActivityCard content={item} currentUserId={userId} onOpen={openActivity} />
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
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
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

      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.primary }]}
        activeOpacity={0.85}
        onPress={() => router.push("/family/create-post")}
      >
        <Plus color={colors.primaryText} size={28} />
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => {
  return {
  container: {
    flex: 1,
  },
  headerFlex: {
    flexDirection: "row",
    alignItems: "center",
  },
  searchBtn: {
    padding: 9,
    borderRadius: 12,
  },
  headerRow: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  fab: {
    position: "absolute",
    bottom: 100,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
};
});
