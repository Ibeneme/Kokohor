import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Clock,
  CheckCircle2,
  Circle,
  BarChart3,
  Search,
  X,
  Vote,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import {
  fetchFamilyFeed,
  votePoll,
  deleteContent,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { useTheme } from "@/src/contexts/ThemeProvider";

import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
// --- STYLED LOADING MODAL ---
const LoadingOverlay = ({ visible }: { visible: boolean }) => {
  const styles = useStyles();

  const { colors } = useTheme();
  return (
    <Modal transparent visible={visible} animationType="fade">
      <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
        <View style={[styles.loaderBox, { backgroundColor: colors.modalBackground, borderColor: colors.border }]}>
          <ActivityIndicator size="large" color={colors.primary} />
          <AppText type="bold" style={[styles.loaderText, { color: colors.primary }]}>
            Updating Polls...
          </AppText>
        </View>
      </View>
    </Modal>
  );
};

const PollsPage = () => {
  const styles = useStyles();

  const router = useRouter();
  const { colors } = useTheme();
  const { familyId, isOwner } = useLocalSearchParams<{
    familyId: string;
    isOwner: string;
  }>();

  const userIsOwner = isOwner === "true";
  const dispatch = useDispatch<AppDispatch>();
  const { user: currentUser } = useSelector((state: RootState) => state.user);
  const { byId, familyIds, loading = false } = useSelector(
    (state: RootState) => state.feed
  );

  const polls = useMemo(() => {
    const ids = (familyId && familyIds[familyId]) || [];
    return ids
      .map((id) => byId[id])
      .filter((c): c is FeedContent => !!c && c.type === "poll")
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [byId, familyIds, familyId]);

  useFeedSocket({ familyIds: familyId ? [familyId] : [] });

  // Loading state managed via local state + Redux sync
  const [isUpdating, setIsUpdating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [optimisticVotes, setOptimisticVotes] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    if (familyId) {
      dispatch(fetchFamilyFeed({ familyId, type: "poll" }));
    }
  }, [familyId, dispatch]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    dispatch(fetchFamilyFeed({ familyId, type: "poll" })).finally(() =>
      setRefreshing(false)
    );
  }, [familyId, dispatch]);

  const filteredPolls = useMemo(() => {
    if (!searchQuery.trim()) return polls;
    return polls.filter(
      (poll) =>
        (poll.title || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (poll.body || "").toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [polls, searchQuery]);

  const isPollClosed = (endDate: string | Date) => {
    if (!endDate) return false;
    return new Date(endDate).getTime() < Date.now();
  };

  const getUserVotedOptionIndex = (poll: FeedContent) => {
    const options: { votes?: string[] }[] = poll.meta?.options || [];
    const idx = options.findIndex((opt) =>
      (opt.votes || []).includes(currentUser?._id)
    );
    return idx >= 0 ? idx : null;
  };

  const handleVote = async (pollId: string, optionIndex: number) => {
    const poll = polls.find((p) => p._id === pollId);
    if (!poll) return;

    if (isPollClosed(poll.meta?.endDate)) {
      appAlert("Poll Closed", "Voting has ended for this poll.");
      return;
    }

    if (getUserVotedOptionIndex(poll) !== null || optimisticVotes[pollId] !== undefined) {
      appAlert("Already Voted", "You have already cast your vote.");
      return;
    }

    setIsUpdating(true); // Start loading modal
    setOptimisticVotes((prev) => ({ ...prev, [pollId]: optionIndex }));

    try {
      await dispatch(votePoll({ id: pollId, optionIndex })).unwrap();
    } catch (error) {
      setOptimisticVotes((prev) => {
        const next = { ...prev };
        delete next[pollId];
        return next;
      });
      appAlert("Error", "Failed to cast vote.");
    } finally {
      setIsUpdating(false); // Stop loading modal
    }
  };

  const renderPollCard = ({ item }: { item: FeedContent }) => {
    const options: { text: string; votes?: string[] }[] =
      item.meta?.options || [];
    const totalVotes = options.reduce(
      (sum, opt) => sum + (opt.votes?.length || 0),
      0
    );
    const closed = isPollClosed(item.meta?.endDate);
    const votedIndex = getUserVotedOptionIndex(item);
    const hasVoted = votedIndex !== null || optimisticVotes[item._id] !== undefined;
    const selectedOptionIndex =
      optimisticVotes[item._id] !== undefined
        ? optimisticVotes[item._id]
        : votedIndex;

    // Creator + launch date
    const author = typeof item.author === "object" ? item.author : null;
    const senderName = author
      ? `${author.firstName || ""} ${author.lastName || ""}`.trim() ||
        "Family member"
      : "Unknown";
    const launchedAt = item.createdAt
      ? new Date(item.createdAt).toLocaleString([], {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

    return (
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
          closed && { backgroundColor: colors.background, borderColor: colors.divider },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <AppText type="bold" style={[styles.pollTitle, { color: colors.text }]}>
                {item.title}
              </AppText>
              {closed && (
                <View style={[styles.closedBadge, { backgroundColor: colors.textMuted }]}>
                  <AppText style={styles.closedBadgeText}>ARCHIVED</AppText>
                </View>
              )}
            </View>

            {/* Who launched + when */}
            <AppText style={[styles.metaLine, { color: colors.textMuted }]}>
              By {senderName}
              {launchedAt ? ` · ${launchedAt}` : ""}
            </AppText>

            {item.body ? (
              <AppText style={[styles.pollDesc, { color: colors.textMuted }]}>{item.body}</AppText>
            ) : null}
          </View>

          {userIsOwner && (
            <TouchableOpacity
              onPress={() => {
                appAlert("Delete Poll", "This action cannot be undone.", [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                      setIsUpdating(true);
                      await dispatch(deleteContent(item._id));
                      setIsUpdating(false);
                    },
                  },
                ]);
              }}
              style={styles.deleteBtn}
            >
              <Trash2 size={20} color={colors.danger} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.optionsContainer}>
          {options.map((opt, optIndex) => {
            const voteCount = opt.votes?.length || 0;
            const percentage =
              totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
            const isSelected = selectedOptionIndex === optIndex;

            return (
              <TouchableOpacity
                key={optIndex}
                style={[
                  styles.optionRow,
                  { backgroundColor: colors.background, borderColor: colors.divider },
                  isSelected && { borderColor: colors.primary, backgroundColor: colors.primary + "1A" },
                  (closed || hasVoted) && { opacity: 0.95 },
                ]}
                onPress={() => handleVote(item._id, optIndex)}
                disabled={closed || hasVoted}
                activeOpacity={0.8}
              >
                {(hasVoted || closed) && (
                  <View
                    style={[
                      styles.progressBg,
                      {
                        width: `${percentage}%`,
                        backgroundColor: isSelected ? colors.primary + "33" : colors.border,
                      },
                    ]}
                  />
                )}
                <View style={styles.optionContent}>
                  <View style={styles.optionTextRow}>
                    {isSelected ? (
                      <CheckCircle2 size={20} color={colors.primary} />
                    ) : (
                      <Circle size={20} color={colors.border} />
                    )}
                    <AppText
                      type={isSelected ? "bold" : "regular"}
                      style={[
                        styles.optionText,
                        { color: isSelected ? colors.text : colors.text },
                      ]}
                    >
                      {opt.text}
                    </AppText>
                  </View>
                  {(hasVoted || closed) && (
                    <AppText type="bold" style={[styles.percentageText, { color: colors.text }]}>
                      {percentage}%
                    </AppText>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={[styles.cardFooter, { borderTopColor: colors.divider }]}>
          <View style={styles.voteSummary}>
            <Vote size={14} color={colors.textMuted} />
            <AppText style={[styles.voteCountText, { color: colors.textMuted }]}>
              {totalVotes} {totalVotes === 1 ? "response" : "responses"}
            </AppText>
          </View>

          <View style={styles.footerRight}>
            <Clock size={14} color={closed ? colors.danger : colors.textMuted} />
            <AppText
              style={[
                styles.dateText,
                { color: closed ? colors.danger : colors.textMuted },
                closed && { fontWeight: "bold" },
              ]}
            >
              {closed
                ? "Poll Ended"
                : `Ends ${new Date(item.meta?.endDate).toLocaleDateString()}`}
            </AppText>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <LoadingOverlay visible={isUpdating || (loading && !refreshing)} />

      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.divider }]}>
        {!isSearchActive ? (
          <>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.headerIcon}
            >
              <ArrowLeft size={24} color={colors.text} />
            </TouchableOpacity>
            <AppText type="bold" style={[styles.headerTitle, { color: colors.text }]}>
              Family Polls
            </AppText>
            <TouchableOpacity
              onPress={() => setIsSearchActive(true)}
              style={styles.headerIcon}
            >
              <Search size={22} color={colors.text} />
            </TouchableOpacity>
          </>
        ) : (
          <View style={[styles.searchBar, { backgroundColor: colors.inputBackground }]}>
            <Search size={20} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search active polls..."
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
              placeholderTextColor={colors.placeholder}
            />
            <TouchableOpacity
              onPress={() => {
                setIsSearchActive(false);
                setSearchQuery("");
              }}
            >
              <X size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      <FlatList
        data={filteredPolls}
        renderItem={renderPollCard}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={[styles.emptyIconBox, { backgroundColor: colors.primary + "26" }]}>
              <BarChart3 size={40} color={colors.primary} />
            </View>
            <AppText type="bold" style={[styles.emptyTitle, { color: colors.text }]}>
              No Polls Yet
            </AppText>
            <AppText style={[styles.emptyText, { color: colors.textMuted }]}>
              Decisions are better together. Start a poll to gather family
              opinions.
            </AppText>
          </View>
        }
      />

      {userIsOwner && (
        <TouchableOpacity
          activeOpacity={0.9}
          style={[styles.fab, { backgroundColor: colors.text }]}
          onPress={() =>
            router.push({
              pathname: "/family/polls/create-poll",
              params: { familyId },
            })
          }
        >
          <Plus size={32} color={colors.background} />
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  container: { flex: 1 },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loaderBox: {
    padding: 30,
    borderRadius: 24,
    alignItems: "center",
    borderWidth: 1,
  },
  loaderText: { marginTop: 12, fontSize: 14 },
  header: {
    height: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  headerIcon: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 46,
    paddingHorizontal: 12,
    borderRadius: 14,
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 16 },
  headerTitle: { fontSize: 20 },
  list: { padding: 20, paddingBottom: 100 },
  card: {
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  pollTitle: { fontSize: 17, flex: 1, lineHeight: 24 },
  closedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  closedBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  pollDesc: { fontSize: 14, marginTop: 6, lineHeight: 20 },
  optionsContainer: { gap: 12 },
  optionRow: {
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: "center",
    overflow: "hidden",
  },
  progressBg: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
  optionContent: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    alignItems: "center",
    zIndex: 1,
  },
  optionTextRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  optionText: { fontSize: 15 },
  percentageText: { fontSize: 15 },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  voteSummary: { flexDirection: "row", alignItems: "center", gap: 6 },
  voteCountText: { fontSize: 13, fontWeight: "500" },
  footerRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  dateText: { fontSize: 13 },
  fab: {
    position: "absolute",
    bottom: 96,
    right: 20,
    width: 68,
    height: 68,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    elevation: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 15,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    marginTop: 100,
    paddingHorizontal: 40,
  },
  emptyIconBox: {
    width: 80,
    height: 80,
    borderRadius: 30,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  emptyTitle: { fontSize: 20, marginBottom: 8 },
  emptyText: {
    fontSize: 15,
    textAlign: "center",
    lineHeight: 22,
  },
  deleteBtn: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  metaLine: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 2,
  },
};
});

export default PollsPage;
