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

import { appAlert } from "@/src/ui/Dialog";
// --- STYLED LOADING MODAL ---
const LoadingOverlay = ({ visible }: { visible: boolean }) => {

  const { colors } = useTheme();
  return (
    <Modal transparent visible={visible} animationType="fade">
      <View className="flex-1 justify-center items-center bg-overlay">
        <View className="p-7.5 rounded-[24px] items-center border bg-modal-background border-border">
          <ActivityIndicator size="large" color={colors.primary} />
          <AppText type="bold" className="mt-3 text-[14px] text-primary">
            Updating Polls...
          </AppText>
        </View>
      </View>
    </Modal>
  );
};

const PollsPage = () => {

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
        className={`rounded-[24px] p-5 mb-5 border ${closed ? "bg-background border-divider" : "bg-card border-border"}`}
      >
        <View className="flex-row justify-between mb-4">
          <View className="flex-1">
            <View className="flex-row items-center gap-2.5 flex-1">
              <AppText type="bold" className="text-[17px] flex-1 leading-[24px] text-text">
                {item.title}
              </AppText>
              {closed && (
                <View className="px-2 py-1 rounded-[6px] bg-text-muted">
                  <AppText className="text-white text-[10px] font-black tracking-[0.5px]">ARCHIVED</AppText>
                </View>
              )}
            </View>

            {/* Who launched + when */}
            <AppText className="text-[13px] mt-1 mb-0.5 text-text-muted">
              By {senderName}
              {launchedAt ? ` · ${launchedAt}` : ""}
            </AppText>

            {item.body ? (
              <AppText className="text-[14px] mt-1.5 leading-[20px] text-text-muted">{item.body}</AppText>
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
              className="w-10 h-10 justify-center items-center"
            >
              <Trash2 size={20} color={colors.danger} />
            </TouchableOpacity>
          )}
        </View>

        <View className="gap-3">
          {options.map((opt, optIndex) => {
            const voteCount = opt.votes?.length || 0;
            const percentage =
              totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
            const isSelected = selectedOptionIndex === optIndex;

            return (
              <TouchableOpacity
                key={optIndex}
                className={`h-14 rounded-[16px] border justify-center overflow-hidden bg-background ${isSelected ? "border-primary" : "border-divider"} ${(closed || hasVoted) ? "opacity-95" : ""}`}
                style={[isSelected && { backgroundColor: colors.primary + "1A" }]}
                onPress={() => handleVote(item._id, optIndex)}
                disabled={closed || hasVoted}
                activeOpacity={0.8}
              >
                {(hasVoted || closed) && (
                  <View
                    className="absolute left-0 top-0 bottom-0"
                    style={{
                        width: `${percentage}%`,
                        backgroundColor: isSelected ? colors.primary + "33" : colors.border,
                      }}
                  />
                )}
                <View className="flex-row justify-between px-4 items-center z-1">
                  <View className="flex-row items-center gap-3">
                    {isSelected ? (
                      <CheckCircle2 size={20} color={colors.primary} />
                    ) : (
                      <Circle size={20} color={colors.border} />
                    )}
                    <AppText
                      type={isSelected ? "bold" : "regular"}
                      className="text-[15px] text-text"
                    >
                      {opt.text}
                    </AppText>
                  </View>
                  {(hasVoted || closed) && (
                    <AppText type="bold" className="text-[15px] text-text">
                      {percentage}%
                    </AppText>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View className="flex-row justify-between mt-5 pt-4 border-t border-t-divider">
          <View className="flex-row items-center gap-1.5">
            <Vote size={14} color={colors.textMuted} />
            <AppText className="text-[13px] font-medium text-text-muted">
              {totalVotes} {totalVotes === 1 ? "response" : "responses"}
            </AppText>
          </View>

          <View className="flex-row items-center gap-1.5">
            <Clock size={14} color={closed ? colors.danger : colors.textMuted} />
            <AppText
              className={`text-[13px] ${closed ? "text-danger" : "text-text-muted"} ${closed ? "font-bold" : ""}`}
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
    <SafeAreaView className="flex-1 bg-background">
      <LoadingOverlay visible={isUpdating || (loading && !refreshing)} />

      <View className="h-17.5 flex-row items-center justify-between px-4 border-b bg-surface border-b-divider">
        {!isSearchActive ? (
          <>
            <TouchableOpacity
              onPress={() => router.back()}
              className="w-10 h-10 justify-center items-center"
            >
              <ArrowLeft size={24} color={colors.text} />
            </TouchableOpacity>
            <AppText type="bold" className="text-[20px] text-text">
              Family Polls
            </AppText>
            <TouchableOpacity
              onPress={() => setIsSearchActive(true)}
              className="w-10 h-10 justify-center items-center"
            >
              <Search size={22} color={colors.text} />
            </TouchableOpacity>
          </>
        ) : (
          <View className="flex-1 flex-row items-center h-11.5 px-3 rounded-[14px] gap-2.5 bg-input-background">
            <Search size={20} color={colors.textMuted} />
            <TextInput
              className="flex-1 text-[16px] text-text"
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
        contentContainerClassName="p-5 pb-25"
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
          <View className="flex-1 items-center mt-25 px-10">
            <View className="w-20 h-20 rounded-[30px] justify-center items-center mb-5" style={{ backgroundColor: colors.primary + "26" }}>
              <BarChart3 size={40} color={colors.primary} />
            </View>
            <AppText type="bold" className="text-[20px] mb-2 text-text">
              No Polls Yet
            </AppText>
            <AppText className="text-[15px] text-center leading-[22px] text-text-muted">
              Decisions are better together. Start a poll to gather family
              opinions.
            </AppText>
          </View>
        }
      />

      {userIsOwner && (
        <TouchableOpacity
          activeOpacity={0.9}
          className="absolute bottom-24 right-5 w-17 h-17 rounded-[24px] justify-center items-center bg-text"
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

export default PollsPage;
