import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Image,
  StyleSheet,
  RefreshControl,
  ListRenderItem,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import {
  Plus,
  ThumbsUp,
  Trash2,
  Users,
  MessageCircle,
  Clock,
  Send,
  ShieldCheck,
} from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import {
  fetchFamilyFeed,
  createContentWithMedia,
  toggleFeedReaction,
  deleteContent,
  addFeedComment,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { formatDistanceToNow } from "date-fns"; // Recommended for "2 days ago" labels
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { useModalBottomInset, sheetBottomPadding } from "@/src/hooks/useBottomInset";

const SuggestionBox = () => {
  const sheetInset = useModalBottomInset();
  const { familyId, familyName } = useLocalSearchParams<{
    familyId: string;
    familyName: string;
  }>();
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const { user: currentUser } = useSelector((state: RootState) => state.user);
  const { byId, familyIds } = useSelector(
    (state: RootState) => state.feed
  );

  const suggestions = useMemo(() => {
    const ids = (familyId && familyIds[familyId]) || [];
    return ids
      .map((id) => byId[id])
      .filter((c): c is FeedContent => !!c && c.type === "suggestion")
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [byId, familyIds, familyId]);

  useFeedSocket({ familyIds: familyId ? [familyId] : [] });

  // State
  const [searchQuery, setSearchQuery] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Form State
  const [form, setForm] = useState({
    title: "",
    description: "",
    visibility: "all" as "all" | "admins",
  });
  const [image, setImage] = useState<string | null>(null);

  // Comment State
  const [activeCommentBox, setActiveCommentBox] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");

  useEffect(() => {
    if (familyId) dispatch(fetchFamilyFeed({ familyId, type: "suggestion" }));
  }, [familyId, dispatch]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    dispatch(fetchFamilyFeed({ familyId, type: "suggestion" })).finally(() =>
      setRefreshing(false)
    );
  }, [familyId, dispatch]);

  const handleSubmit = async () => {
    if (!form.title.trim() || !form.description.trim()) {
      appAlert("Missing Fields", "Please provide a title and description.");
      return;
    }
    setIsSubmitting(true);

    const result = await dispatch(
      createContentWithMedia({
        type: "suggestion",
        family: familyId as string,
        visibility: "family",
        title: form.title.trim(),
        body: form.description.trim(),
        meta: { audience: form.visibility, status: "pending" },
        images: image ? [{ uri: image }] : undefined,
      })
    );
    setIsSubmitting(false);
    if (createContentWithMedia.fulfilled.match(result)) {
      setModalVisible(false);
      setForm({ title: "", description: "", visibility: "all" });
      setImage(null);
    }
  };

  const handleSendComment = (suggestionId: string) => {
    if (!commentText.trim()) return;
    dispatch(addFeedComment({ contentId: suggestionId, text: commentText.trim() }));
    setCommentText("");
  };

  const renderSuggestion: ListRenderItem<FeedContent> = ({ item }) => {
    const author = typeof item.author === "object" ? item.author : null;
    const audience = item.meta?.audience || "all";
    const isOwner = author?._id === currentUser?._id;
    const visibleComments = item.comments?.filter((c) => !c.isDeleted) || [];
    const hasUpvoted = item.reactions?.some(
      (r) => r.type === "like" && r.user === currentUser?._id
    );
    const upvoteCount =
      item.reactions?.filter((r) => r.type === "like").length || 0;

    return (
      <View className="rounded-[16px] m-4 overflow-hidden bg-card">
        {/* Visibility Badge */}
        <View
          className="absolute top-2.5 right-2.5 z-10 flex-row items-center gap-1 px-2 py-1 rounded-[12px]"
          style={{ backgroundColor: audience === "admins" ? colors.accent + "26" : colors.success + "26" }}
        >
          {audience === "admins" ? (
            <ShieldCheck size={12} color={colors.accent} />
          ) : (
            <Users size={12} color={colors.success} />
          )}
          <AppText
            className={`text-[10px] font-bold ${audience === "admins" ? "text-accent" : "text-success"}`}
          >
            {audience === "admins" ? "Admins Only" : "Everyone"}
          </AppText>
        </View>

        {!!item.images?.[0]?.url && (
          <Image source={{ uri: item.images[0].url }} className="w-full h-37.5" />
        )}

        <View className="p-4">
          <View className="flex-row justify-between">
            <AppText type="bold" className="text-[18px] flex-1 text-text">
              {item.title}
            </AppText>
            {isOwner && (
              <TouchableOpacity
                onPress={() => dispatch(deleteContent(item._id))}
              >
                <Trash2 size={18} color={colors.danger} />
              </TouchableOpacity>
            )}
          </View>

          <AppText className="my-2 text-text-muted">{item.body}</AppText>

          <View className="flex-row items-center gap-[5px] mb-2.5">
            <Clock size={14} color={colors.textMuted} />
            <AppText className="text-[12px] text-text-muted">
              {item.createdAt
                ? formatDistanceToNow(new Date(item.createdAt), {
                    addSuffix: true,
                  })
                : "Just now"}
            </AppText>
          </View>

          <View className="flex-row justify-between items-center border-t pt-3 border-t-divider">
            <View className="flex-row items-center gap-2">
              <View className="w-7.5 h-7.5 rounded-[15px] justify-center items-center bg-primary">
                <AppText className="text-primary-text text-[12px] font-bold">
                  {author?.firstName?.[0] || "U"}
                </AppText>
              </View>
              <AppText className="text-[13px] text-text">
                {author?.firstName} {author?.lastName}
              </AppText>
            </View>

            <View className="flex-row gap-[15px]">
              <TouchableOpacity
                className={`flex-row items-center gap-[5px] p-2 rounded-[12px] ${hasUpvoted ? "bg-primary" : "bg-input-background"}`}
                onPress={() =>
                  currentUser?._id &&
                  dispatch(
                    toggleFeedReaction({
                      contentId: item._id,
                      type: "like",
                      userId: currentUser._id,
                    })
                  )
                }
              >
                <ThumbsUp size={18} color={hasUpvoted ? colors.primaryText : colors.textMuted} />
                <AppText
                  className={`text-[12px] font-bold ${hasUpvoted ? "text-primary-text" : "text-text-muted"}`}
                >
                  {upvoteCount}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-row items-center gap-[5px] p-2 rounded-[12px] bg-input-background"
                onPress={() =>
                  setActiveCommentBox(
                    activeCommentBox === item._id ? null : item._id
                  )
                }
              >
                <MessageCircle size={18} color={colors.textMuted} />
                <AppText className="text-[12px] font-bold text-text-muted">
                  {visibleComments.length}
                </AppText>
              </TouchableOpacity>
            </View>
          </View>

          {/* Comment Section */}
          {activeCommentBox === item._id && (
            <View className="mt-[15px] p-2.5 rounded-[12px] bg-input-background">
              {visibleComments.map((c) => {
                const commentAuthor =
                  typeof c.author === "object" ? c.author : null;
                return (
                  <View key={c._id} className="flex-row mb-[5px]">
                    <AppText type="bold" className="text-[12px] text-text">
                      {commentAuthor?.firstName}:{" "}
                    </AppText>
                    <AppText className="text-[12px] text-text-muted">{c.text}</AppText>
                  </View>
                );
              })}
              <View className="flex-row items-center gap-2.5 mt-2.5">
                <TextInput
                  className="flex-1 p-2 rounded-[8px] border bg-surface border-border text-text"
                  placeholder="Write a comment..."
                  placeholderTextColor={colors.placeholder}
                  value={commentText}
                  onChangeText={setCommentText}
                />
                <TouchableOpacity onPress={() => handleSendComment(item._id)}>
                  <Send size={20} color={colors.primary} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      {/* ... Header remains the same ... */}

      <FlatList
        data={suggestions.filter(
          (s) =>
            (s.title || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
            (s.body || "").toLowerCase().includes(searchQuery.toLowerCase())
        )}
        renderItem={renderSuggestion}
        keyExtractor={(item) => item._id}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.text} />
        }
      />

      <TouchableOpacity
        className="absolute bottom-24 right-5 w-14 h-14 rounded-[28px] justify-center items-center bg-primary"
        onPress={() => setModalVisible(true)}
      >
        <Plus size={28} color={colors.primaryText} />
      </TouchableOpacity>

      <Modal visible={modalVisible} transparent animationType="slide">
        <View className="flex-1 justify-center p-5 bg-overlay">
          <KeyboardAvoidingView behavior="padding" className="rounded-[20px] p-5 bg-modal-background" style={sheetBottomPadding(styles.modalContent, sheetInset)}>
            <AppText type="bold" className="text-[20px] mb-5 text-text">
              New Suggestion
            </AppText>

            <AppText className="text-[14px] mb-2 text-text-muted">Who can see this?</AppText>
            <View className="flex-row gap-2.5 mb-5">
              <TouchableOpacity
                className={`flex-1 p-2.5 rounded-[10px] border items-center ${form.visibility === "all" ? "border-primary bg-primary" : "border-border bg-transparent"}`}
                onPress={() => setForm({ ...form, visibility: "all" })}
              >
                <AppText className={`${form.visibility === "all" ? "text-primary-text" : "text-text"}`}>
                  Everyone
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className={`flex-1 p-2.5 rounded-[10px] border items-center ${form.visibility === "admins" ? "border-primary bg-primary" : "border-border bg-transparent"}`}
                onPress={() => setForm({ ...form, visibility: "admins" })}
              >
                <AppText
                  className={`${form.visibility === "admins" ? "text-primary-text" : "text-text"}`}
                >
                  Admins Only
                </AppText>
              </TouchableOpacity>
            </View>

            <TextInput
              className="border rounded-[10px] p-3 mb-[15px] bg-input-background border-border text-text"
              placeholder="Title"
              placeholderTextColor={colors.placeholder}
              onChangeText={(t) => setForm({ ...form, title: t })}
            />
            <TextInput
              className="border rounded-[10px] p-3 mb-[15px] h-25 bg-input-background border-border text-text"
              multiline
              placeholder="Description"
              placeholderTextColor={colors.placeholder}
              onChangeText={(t) => setForm({ ...form, description: t })}
            />

            <TouchableOpacity
              className={`p-[15px] rounded-[10px] items-center bg-primary ${isSubmitting ? "opacity-60" : "opacity-100"}`}
              onPress={handleSubmit}
              disabled={isSubmitting}
            >
              <AppText type="bold" className="text-primary-text">
                Post Idea
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setModalVisible(false)}
              className="mt-[15px] items-center"
            >
              <AppText className="text-text-muted">Cancel</AppText>
            </TouchableOpacity>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  modalContent: { borderRadius: 20, padding: 20 },
});

export default SuggestionBox;
