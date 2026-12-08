import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { ArrowLeft, Lock } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchContentById,
  toggleFeedReaction,
  addFeedComment,
  repostContent,
  votePoll,
  FeedContent,
  ReactionType,
} from "@/src/redux/slices/feedSlice";
import { FeedCard } from "@/src/components/feed/FeedCard";
import { RepostPicker } from "@/src/components/feed/RepostPicker";
import { getAuthToken } from "@/src/redux/services/secureStore";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";

/**
 * Post detail — opened from a Home card, or from a shared link
 * (https://kokohorcircle.com/post/<id> or kokohor://post/<id>; expo-router
 * maps both to this route). Family-only posts need membership.
 */
export default function PostDetailScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { id } = useLocalSearchParams<{ id: string }>();
  const content = useSelector((s: RootState) =>
    id ? s.feed.byId[id] : undefined,
  );
  const userId = useSelector((s: RootState) => s.user.user?._id);
  const families = useSelector((s: RootState) => s.family.families);
  // A cold start from a shared link skips app/index.tsx, so check the stored
  // token directly instead of waiting for the profile to load.
  const [hasToken, setHasToken] = useState<boolean | null>(
    userId ? true : null,
  );
  useEffect(() => {
    if (userId) {
      setHasToken(true);
      return;
    }
    getAuthToken()
      .then((t) => {
        setHasToken(!!t);
        if (t) dispatch(fetchUserProfile());
      })
      .catch(() => setHasToken(false));
  }, [userId, dispatch]);
  const isSignedIn = hasToken === true;

  const [status, setStatus] = useState<
    "loading" | "ok" | "forbidden" | "missing" | "error"
  >(content ? "ok" : "loading");
  const [repostTarget, setRepostTarget] = useState<FeedContent | null>(null);

  const load = useCallback(async () => {
    if (!id || !isSignedIn) return;
    try {
      await dispatch(fetchContentById(id)).unwrap();
      setStatus("ok");
    } catch (e: any) {
      const msg = String(e || "").toLowerCase();
      if (msg.includes("not authorized") || msg.includes("member"))
        setStatus("forbidden");
      else if (msg.includes("not found")) setStatus("missing");
      else setStatus(content ? "ok" : "error");
    }
  }, [dispatch, id, isSignedIn, content]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isSignedIn]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home");
  };

  const handleReact = (contentId: string, type: ReactionType) => {
    if (userId) dispatch(toggleFeedReaction({ contentId, type, userId }));
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} hitSlop={10}>
          <ArrowLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Post
        </AppText>
        <View style={{ width: 24 }} />
      </View>

      {hasToken === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !isSignedIn ? (
        <View style={styles.center}>
          <Lock size={36} color={colors.textMuted} />
          <AppText type="bold" style={styles.stateTitle}>
            Sign in to view this post
          </AppText>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => router.replace("/(auth)/sign-in")}
          >
            <AppText type="bold" style={styles.btnText}>
              Sign in
            </AppText>
          </TouchableOpacity>
        </View>
      ) : status === "loading" && !content ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : content ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 120 }}
          >
            <FeedCard
              content={content}
              currentUserId={userId}
              expanded
              onReact={handleReact}
              onAddComment={(contentId, text, opts) =>
                dispatch(
                  addFeedComment({
                    contentId,
                    text,
                    parent: opts?.parent,
                    mentions: opts?.mentions,
                  }),
                )
              }
              onRepost={setRepostTarget}
              onVotePoll={(contentId, optionIndex) =>
                dispatch(votePoll({ id: contentId, optionIndex }))
              }
            />
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.center}>
          <Lock size={36} color={colors.textMuted} />
          <AppText type="bold" style={styles.stateTitle}>
            {status === "forbidden"
              ? "This post is shared inside a family circle"
              : status === "missing"
                ? "This post isn't available"
                : "Couldn't load this post"}
          </AppText>
          <AppText style={styles.stateText}>
            {status === "forbidden"
              ? "Only members of that family can see it. Ask a member for an invite code."
              : status === "missing"
                ? "It may have been deleted."
                : "Check your connection and try again."}
          </AppText>
          {status === "error" && (
            <TouchableOpacity style={styles.btn} onPress={load}>
              <AppText type="bold" style={styles.btnText}>
                Retry
              </AppText>
            </TouchableOpacity>
          )}
        </View>
      )}

      <RepostPicker
        visible={!!repostTarget}
        families={families}
        onSelect={(familyId) => {
          if (repostTarget)
            dispatch(
              repostContent({
                id: repostTarget._id,
                family: familyId,
                visibility: "family",
              }),
            );
          setRepostTarget(null);
        }}
        onClose={() => setRepostTarget(null)}
      />
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background, padding: 14 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.divider,
  },
  headerTitle: { fontSize: 18, color: c.text },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 10,
  },
  stateTitle: { fontSize: 17, color: c.text, textAlign: "center" },
  stateText: {
    fontSize: 14,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 20,
  },
  btn: {
    marginTop: 8,
    backgroundColor: c.primary,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
  },
  btnText: { color: c.primaryText, fontSize: 15 },
}));
