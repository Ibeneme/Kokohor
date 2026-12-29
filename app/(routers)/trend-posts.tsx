import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { ChevronLeft, Hash } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { useTapGuard } from "@/src/utils/useSingleFlight";
import { AppDispatch, RootState } from "@/src/redux/store";
import axiosInstance from "@/src/redux/services/axiosInstance";
import {
  FeedContent,
  feedItemUpdated,
  toggleFeedReaction,
  addFeedComment,
  repostContent,
  votePoll,
} from "@/src/redux/slices/feedSlice";
import type { ReactionType } from "@/src/redux/slices/feedSlice";
import { FeedCard } from "@/src/components/feed/FeedCard";
import { RepostPicker } from "@/src/components/feed/RepostPicker";

const PAGE = 20;

/**
 * Every post carrying one hashtag — what you see after tapping a trend.
 * Posts are put in the shared feed store, so reacting, commenting and
 * voting here behave exactly as on Home.
 */
export default function TrendPostsScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { tag: rawTag } = useLocalSearchParams<{ tag?: string }>();
  const tag = String(rawTag || "").replace(/^#/, "");

  const userId = useSelector((s: RootState) => s.user.user?._id);
  const families = useSelector((s: RootState) => s.family.families);
  const byId = useSelector((s: RootState) => s.feed.byId);

  const [ids, setIds] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repostTarget, setRepostTarget] = useState<FeedContent | null>(null);

  const load = useCallback(
    async (p: number) => {
      const res = await axiosInstance.get(`/feed/tag/${encodeURIComponent(tag)}`, {
        params: { page: p, limit: PAGE },
      });
      const items = (res.data?.items || []) as FeedContent[];
      items.forEach((it) => dispatch(feedItemUpdated(it)));
      setTotal(Number(res.data?.total) || 0);
      setPage(p);
      setIds((prev) => {
        const next = p === 1 ? [] : [...prev];
        items.forEach((it) => {
          if (!next.includes(it._id)) next.push(it._id);
        });
        return next;
      });
      setError(null);
    },
    [tag, dispatch],
  );

  useEffect(() => {
    if (!tag) return;
    setLoading(true);
    load(1)
      .catch((e: any) =>
        setError(
          e?.type === "NETWORK"
            ? "Can't reach the server. Pull down to try again."
            : e?.message || "Couldn't load these posts.",
        ),
      )
      .finally(() => setLoading(false));
  }, [tag, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load(1);
    } catch (e: any) {
      setError(e?.message || "Couldn't load these posts.");
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const onEndReached = useCallback(async () => {
    if (loadingMore || loading || ids.length >= total) return;
    setLoadingMore(true);
    try {
      await load(page + 1);
    } catch {
      // keep what is shown; the next scroll tries again
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, loading, ids.length, total, load, page]);

  const handleReact = useCallback(
    (contentId: string, type: ReactionType) => {
      if (userId) dispatch(toggleFeedReaction({ contentId, type, userId }));
    },
    [dispatch, userId],
  );
  const handleAddComment = useCallback(
    (contentId: string, text: string, opts?: { parent?: string | null; mentions?: string[] }) => {
      dispatch(addFeedComment({ contentId, text, parent: opts?.parent, mentions: opts?.mentions }));
    },
    [dispatch],
  );
  const handleVotePoll = useCallback(
    (contentId: string, optionIndex: number) => {
      dispatch(votePoll({ id: contentId, optionIndex }));
    },
    [dispatch],
  );
  const handleRepostPick = useCallback(
    (familyId: string) => {
      if (repostTarget) {
        dispatch(repostContent({ id: repostTarget._id, family: familyId, visibility: "family" }));
      }
      setRepostTarget(null);
    },
    [dispatch, repostTarget],
  );

  const goBack = useTapGuard(() => router.back());
  const posts = ids.map((id) => byId[id]).filter(Boolean) as FeedContent[];

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} style={styles.backBtn} hitSlop={10}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <AppText type="bold" style={styles.title} numberOfLines={1}>
            #{tag}
          </AppText>
          {!loading && !error && (
            <AppText style={styles.sub}>
              {total} {total === 1 ? "post" : "posts"}
            </AppText>
          )}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={tc.primary} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => (
            <View style={{ padding: Platform.OS === "web" ? 0 : 14 }}>
              <FeedCard
                content={item}
                currentUserId={userId}
                onReact={handleReact}
                onAddComment={handleAddComment}
                onRepost={setRepostTarget}
                onVotePoll={handleVotePoll}
              />
            </View>
          )}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tc.primary} />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={tc.primary} /> : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Hash size={26} color={tc.textMuted} />
              <AppText type="bold" style={styles.emptyTitle}>
                {error ? "Couldn't load posts" : "No posts yet"}
              </AppText>
              <AppText style={styles.emptyText}>
                {error || `Nothing you can see uses #${tag} right now.`}
              </AppText>
            </View>
          }
          contentContainerStyle={{ paddingBottom: 40 }}
        />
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
  container: { flex: 1, backgroundColor: c.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  backBtn: { padding: 2 },
  title: { fontSize: 18, color: c.text },
  sub: { fontSize: 12.5, color: c.textMuted, marginTop: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", paddingTop: 80, paddingHorizontal: 30, gap: 8 },
  emptyTitle: { fontSize: 16, color: c.text },
  emptyText: { fontSize: 13.5, color: c.textMuted, textAlign: "center" },
}));
