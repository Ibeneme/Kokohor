import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { ChevronLeft, Hash } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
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
    <SafeAreaView className="flex-1 bg-background" edges={["top", "left", "right"]}>
      <View className="flex-row items-center gap-2.5 px-3.5 py-3 border-b-[0.5px] border-b-border">
        <TouchableOpacity onPress={goBack} className="p-0.5" hitSlop={10}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <View className="flex-1">
          <AppText type="bold" className="text-[18px] text-text" numberOfLines={1}>
            #{tag}
          </AppText>
          {!loading && !error && (
            <AppText className="text-[12.5px] text-text-muted mt-px">
              {total} {total === 1 ? "post" : "posts"}
            </AppText>
          )}
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={tc.primary} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => (
            <View className="p-3.5 web:p-0">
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
            <View className="items-center pt-20 px-7.5 gap-2">
              <Hash size={26} color={tc.textMuted} />
              <AppText type="bold" className="text-[16px] text-text">
                {error ? "Couldn't load posts" : "No posts yet"}
              </AppText>
              <AppText className="text-[13.5px] text-text-muted text-center">
                {error || `Nothing you can see uses #${tag} right now.`}
              </AppText>
            </View>
          }
          contentContainerClassName="pb-10"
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
