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
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        {/* Visibility Badge */}
        <View
          style={[
            styles.badge,
            { backgroundColor: audience === "admins" ? colors.accent + "26" : colors.success + "26" },
          ]}
        >
          {audience === "admins" ? (
            <ShieldCheck size={12} color={colors.accent} />
          ) : (
            <Users size={12} color={colors.success} />
          )}
          <AppText
            style={{
              color: audience === "admins" ? colors.accent : colors.success,
              fontSize: 10,
              fontWeight: "bold",
            }}
          >
            {audience === "admins" ? "Admins Only" : "Everyone"}
          </AppText>
        </View>

        {!!item.images?.[0]?.url && (
          <Image source={{ uri: item.images[0].url }} style={styles.cardImage} />
        )}

        <View style={styles.cardContent}>
          <View style={styles.cardHeader}>
            <AppText type="bold" style={[styles.cardTitle, { color: colors.text }]}>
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

          <AppText style={[styles.cardDescription, { color: colors.textMuted }]}>{item.body}</AppText>

          <View style={styles.metaRow}>
            <Clock size={14} color={colors.textMuted} />
            <AppText style={[styles.dateText, { color: colors.textMuted }]}>
              {item.createdAt
                ? formatDistanceToNow(new Date(item.createdAt), {
                    addSuffix: true,
                  })
                : "Just now"}
            </AppText>
          </View>

          <View style={[styles.cardFooter, { borderTopColor: colors.divider }]}>
            <View style={styles.authorInfo}>
              <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
                <AppText style={{ color: colors.primaryText, fontSize: 12, fontWeight: "bold" }}>
                  {author?.firstName?.[0] || "U"}
                </AppText>
              </View>
              <AppText style={[styles.authorName, { color: colors.text }]}>
                {author?.firstName} {author?.lastName}
              </AppText>
            </View>

            <View style={styles.actionButtons}>
              <TouchableOpacity
                style={[
                  styles.iconButton,
                  { backgroundColor: hasUpvoted ? colors.primary : colors.inputBackground },
                ]}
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
                  style={[
                    styles.actionCount,
                    { color: hasUpvoted ? colors.primaryText : colors.textMuted },
                  ]}
                >
                  {upvoteCount}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.iconButton, { backgroundColor: colors.inputBackground }]}
                onPress={() =>
                  setActiveCommentBox(
                    activeCommentBox === item._id ? null : item._id
                  )
                }
              >
                <MessageCircle size={18} color={colors.textMuted} />
                <AppText style={[styles.actionCount, { color: colors.textMuted }]}>
                  {visibleComments.length}
                </AppText>
              </TouchableOpacity>
            </View>
          </View>

          {/* Comment Section */}
          {activeCommentBox === item._id && (
            <View style={[styles.commentSection, { backgroundColor: colors.inputBackground }]}>
              {visibleComments.map((c) => {
                const commentAuthor =
                  typeof c.author === "object" ? c.author : null;
                return (
                  <View key={c._id} style={styles.commentItem}>
                    <AppText type="bold" style={[styles.commentUser, { color: colors.text }]}>
                      {commentAuthor?.firstName}:{" "}
                    </AppText>
                    <AppText style={[styles.commentText, { color: colors.textMuted }]}>{c.text}</AppText>
                  </View>
                );
              })}
              <View style={styles.commentInputRow}>
                <TextInput
                  style={[styles.commentInput, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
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
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={["top"]}>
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
        style={[styles.fab, { backgroundColor: colors.primary }]}
        onPress={() => setModalVisible(true)}
      >
        <Plus size={28} color={colors.primaryText} />
      </TouchableOpacity>

      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <KeyboardAvoidingView behavior="padding" style={[styles.modalContent, { backgroundColor: colors.modalBackground }, sheetBottomPadding(styles.modalContent, sheetInset)]}>
            <AppText type="bold" style={[styles.modalTitle, { color: colors.text }]}>
              New Suggestion
            </AppText>

            <AppText style={[styles.label, { color: colors.textMuted }]}>Who can see this?</AppText>
            <View style={styles.visibilityToggle}>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  {
                    borderColor: form.visibility === "all" ? colors.primary : colors.border,
                    backgroundColor: form.visibility === "all" ? colors.primary : "transparent",
                  },
                ]}
                onPress={() => setForm({ ...form, visibility: "all" })}
              >
                <AppText style={{ color: form.visibility === "all" ? colors.primaryText : colors.text }}>
                  Everyone
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.toggleBtn,
                  {
                    borderColor: form.visibility === "admins" ? colors.primary : colors.border,
                    backgroundColor: form.visibility === "admins" ? colors.primary : "transparent",
                  },
                ]}
                onPress={() => setForm({ ...form, visibility: "admins" })}
              >
                <AppText
                  style={{ color: form.visibility === "admins" ? colors.primaryText : colors.text }}
                >
                  Admins Only
                </AppText>
              </TouchableOpacity>
            </View>

            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
              placeholder="Title"
              placeholderTextColor={colors.placeholder}
              onChangeText={(t) => setForm({ ...form, title: t })}
            />
            <TextInput
              style={[styles.input, { height: 100, backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
              multiline
              placeholder="Description"
              placeholderTextColor={colors.placeholder}
              onChangeText={(t) => setForm({ ...form, description: t })}
            />

            <TouchableOpacity
              style={[styles.submitButton, { backgroundColor: colors.primary, opacity: isSubmitting ? 0.6 : 1 }]}
              onPress={handleSubmit}
              disabled={isSubmitting}
            >
              <AppText type="bold" style={{ color: colors.primaryText }}>
                Post Idea
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setModalVisible(false)}
              style={{ marginTop: 15, alignItems: "center" }}
            >
              <AppText style={{ color: colors.textMuted }}>Cancel</AppText>
            </TouchableOpacity>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  card: {
    borderRadius: 16,
    margin: 16,
    overflow: "hidden",
    elevation: 2,
  },
  cardImage: { width: "100%", height: 150 },
  cardContent: { padding: 16 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between" },
  cardTitle: { fontSize: 18, flex: 1 },
  cardDescription: { marginVertical: 8 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 10,
  },
  dateText: { fontSize: 12 },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    paddingTop: 12,
  },
  authorInfo: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
  },
  authorName: { fontSize: 13 },
  actionButtons: { flexDirection: "row", gap: 15 },
  iconButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    padding: 8,
    borderRadius: 12,
  },
  actionCount: { fontSize: 12, fontWeight: "bold" },
  commentSection: {
    marginTop: 15,
    padding: 10,
    borderRadius: 12,
  },
  commentItem: { flexDirection: "row", marginBottom: 5 },
  commentUser: { fontSize: 12 },
  commentText: { fontSize: 12 },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
  },
  commentInput: {
    flex: 1,
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  badge: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  fab: {
    position: "absolute",
    bottom: 96,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  modalContent: { borderRadius: 20, padding: 20 },
  modalTitle: { fontSize: 20, marginBottom: 20 },
  label: { fontSize: 14, marginBottom: 8 },
  visibilityToggle: { flexDirection: "row", gap: 10, marginBottom: 20 },
  toggleBtn: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 15,
  },
  submitButton: {
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
  },
});

export default SuggestionBox;
