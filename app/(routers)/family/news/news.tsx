import React, { useEffect, useState, useRef, memo } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Keyboard,
  ActivityIndicator,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Plus,
  Trash2,
  Edit,
  ArrowLeft,
  Play,
  Pause,
  AlertTriangle,
  Heart,
  MessageCircle,
  Send,
  X,
  Volume2,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { Audio } from "expo-av";
import { Image } from "expo-image";
import {
  fetchFamilyFeed,
  deleteContent,
  toggleFeedReaction,
  addFeedComment,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { useTheme } from "@/src/contexts/ThemeProvider";

import { makeThemedStyles } from "@/src/theme/themed";
const NewsItem = memo(
  ({
    item,
    userId,
    isOwner,
    playingVoiceId,
    onPlayVoice,
    onStopVoice,
    onLike,
    onComment,
    onDelete,
    onViewComments,
    onZoomImage,
    familyId,
  }: any) => {
  const styles = useStyles();

    const router = useRouter();
    const { colors } = useTheme();
    const [commentText, setCommentText] = useState("");
    const [showInput, setShowInput] = useState(false);
    const [expanded, setExpanded] = useState(false);

    const visibleComments = (item?.comments ?? []).filter((c: any) => !c.isDeleted);
    const isLiked = (item?.reactions ?? []).some((r: any) => r.user === userId && r.type === "like");
    const likeCount = (item?.reactions ?? []).filter((r: any) => r.type === "like").length;
    const canEdit =
      isOwner === "true" || isOwner === true || item?.author?._id === userId;

    const TEXT_LIMIT = 120;
    const isLongText = (item?.body?.length ?? 0) > TEXT_LIMIT;
    const displayContent =
      isLongText && !expanded
        ? `${item.body.substring(0, TEXT_LIMIT)}...`
        : item?.body ?? "";

    const handleSend = () => {
      if (!commentText.trim()) return;
      onComment(item._id, commentText.trim());
      setCommentText("");
      setShowInput(false);
      Keyboard.dismiss();
    };

    return (
      <View style={[styles.newsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {/* AUTHOR HEADER */}
        <View style={styles.cardHeader}>
          <TouchableOpacity
            style={styles.authorSection}
            onPress={() =>
              item?.author?._id &&
              router.push(`/profile/profile?id=${item.author._id}`)
            }
          >
            <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
              <AppText type="bold" style={{ color: colors.primaryText, fontSize: 16 }}>
                {item?.author?.firstName?.[0] ?? "?"}
              </AppText>
            </View>
            <View>
              <AppText type="bold" style={[styles.authorName, { color: colors.text }]}>
                {`${item?.author?.firstName ?? ""} ${
                  item?.author?.lastName ?? ""
                }`}
              </AppText>
              <AppText style={[styles.dateText, { color: colors.textMuted }]}>
                {item?.createdAt
                  ? new Date(item.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })
                  : "—"}
              </AppText>
            </View>
          </TouchableOpacity>

          {canEdit && (
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: "/(routers)/family/news/EditNewsPage",
                    params: { newsId: item._id, familyId },
                  })
                }
                style={styles.editBtn}
              >
                <Edit size={16} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onDelete(item._id)}
                style={styles.trashBtn}
              >
                <Trash2 size={16} color={colors.danger} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* MEDIA */}
        {item?.images?.length > 0 && (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => onZoomImage(item.images[0].url)}
          >
            <Image
              source={{ uri: item.images[0].url }}
              style={[styles.cardImage, { backgroundColor: colors.inputBackground }]}
              contentFit="cover"
              transition={300}
            />
          </TouchableOpacity>
        )}

        <View style={styles.cardContentBody}>
          <AppText type="bold" style={[styles.title, { color: colors.text }]}>
            {item?.title ?? "Untitled Update"}
          </AppText>
          <AppText style={[styles.content, { color: colors.text }]}>{displayContent}</AppText>

          {isLongText && (
            <TouchableOpacity onPress={() => setExpanded(!expanded)}>
              <AppText style={[styles.seeMore, { color: colors.primary }]}>
                {expanded ? "Read Less" : "Read More"}
              </AppText>
            </TouchableOpacity>
          )}

          {item?.voiceNote?.url && (
            <TouchableOpacity
              style={[
                styles.voiceBtn,
                { backgroundColor: colors.primary + "14", borderColor: colors.primary + "33" },
                playingVoiceId === item._id && { backgroundColor: colors.primary, borderColor: colors.primary },
              ]}
              onPress={() =>
                playingVoiceId === item._id
                  ? onStopVoice()
                  : onPlayVoice(item._id, item.voiceNote.url)
              }
            >
              <View style={[styles.voiceIcon, { backgroundColor: colors.card }]}>
                {playingVoiceId === item._id ? (
                  <Pause size={18} color={colors.text} />
                ) : (
                  <Play size={18} color={colors.text} />
                )}
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <AppText type="bold" style={{ fontSize: 13, color: colors.text }}>
                  Voice Update
                </AppText>
                <AppText style={{ fontSize: 11, color: colors.textMuted }}>
                  {playingVoiceId === item._id ? "Playing..." : "Tap to listen"}
                </AppText>
              </View>
              <Volume2 size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* INTERACTIONS */}
          <View style={styles.interactionBar}>
            <TouchableOpacity
              style={[
                styles.pill,
                { backgroundColor: colors.inputBackground },
                isLiked && { backgroundColor: colors.danger + "26" },
              ]}
              onPress={() => onLike(item._id)}
            >
              <Heart
                size={20}
                color={isLiked ? colors.danger : colors.text}
                fill={isLiked ? colors.danger : "transparent"}
              />
              <AppText type="bold" style={[styles.interactionText, { color: colors.text }]}>
                {likeCount}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.pill, { backgroundColor: colors.inputBackground }]}
              onPress={() => setShowInput((prev) => !prev)}
            >
              <MessageCircle size={20} color={colors.text} />
              <AppText type="bold" style={[styles.interactionText, { color: colors.text }]}>
                {visibleComments.length}
              </AppText>
            </TouchableOpacity>
          </View>

          {/* COMMENTS PREVIEW */}
          {visibleComments.length > 0 && (
            <View style={[styles.commentsPreview, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
              {visibleComments.slice(-2).map((comment: any, idx: number) => (
                <View key={idx} style={styles.commentItem}>
                  <AppText type="bold" style={[styles.commentAuthor, { color: colors.text }]}>
                    {comment?.author?.firstName ?? "User"}
                  </AppText>
                  <AppText style={[styles.commentText, { color: colors.textMuted }]} numberOfLines={1}>
                    {comment?.text ?? ""}
                  </AppText>
                </View>
              ))}
              {visibleComments.length > 2 && (
                <TouchableOpacity onPress={() => onViewComments(item)}>
                  <AppText style={[styles.viewAllText, { color: colors.text }]}>
                    View all {visibleComments.length} responses
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          {showInput && (
            <View style={[styles.commentInputContainer, { borderTopColor: colors.divider }]}>
              <TextInput
                style={[styles.commentInput, { backgroundColor: colors.inputBackground, color: colors.text }]}
                placeholder="Say something to the family..."
                placeholderTextColor={colors.placeholder}
                value={commentText}
                onChangeText={setCommentText}
                multiline
                maxLength={300}
                autoFocus
              />
              <TouchableOpacity
                onPress={handleSend}
                disabled={!commentText.trim()}
                style={[
                  styles.sendBtn,
                  { backgroundColor: colors.primary, opacity: commentText.trim() ? 1 : 0.4 },
                ]}
              >
                <Send size={16} color={colors.primaryText} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    );
  }
);

export default function NewsFeedPage() {
  const styles = useStyles();

  const router = useRouter();
  const { colors } = useTheme();
  const dispatch = useDispatch<AppDispatch>();
  const { familyId, familyName, isOwner } = useLocalSearchParams<{
    familyId: string;
    familyName: string;
    isOwner: string;
  }>();
  const { user } = useSelector((state: RootState) => state.user);
  const loading = useSelector((state: RootState) => state.feed.loading);
  const feedById = useSelector((state: RootState) => state.feed.byId);
  const familyFeedIds = useSelector(
    (state: RootState) => state.feed.familyIds[familyId as string] || []
  );
  // This family's feed holds every type; news.tsx only ever shows "news".
  const news = React.useMemo(
    () =>
      (familyFeedIds.map((id) => feedById[id]).filter(Boolean) as FeedContent[])
        .filter((c) => c.type === "news")
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [familyFeedIds, feedById]
  );

  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const feedSoundsRef = useRef<Record<string, Audio.Sound>>({});
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  // Re-derived from the live store (not a snapshot) so a comment/reaction
  // arriving over the socket while this post is open updates immediately.
  const selectedPost = selectedPostId ? feedById[selectedPostId] : null;
  const [detailCommentText, setDetailCommentText] = useState("");
  const [zoomImage, setZoomImage] = useState<string | null>(null);

  // Real-time updates for this family's feed (see src/hooks/useFeedSocket.ts).
  useFeedSocket({ familyIds: familyId ? [familyId as string] : [] });

  useEffect(() => {
    if (familyId) dispatch(fetchFamilyFeed({ familyId: familyId as string, type: "news" }));
    return () => {
      Object.values(feedSoundsRef.current).forEach((sound) =>
        sound.unloadAsync()
      );
      feedSoundsRef.current = {};
    };
  }, [familyId, dispatch]);

  const playFeedVoice = async (newsId: string, url: string) => {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      if (playingVoiceId && playingVoiceId !== newsId)
        await feedSoundsRef.current[playingVoiceId]?.pauseAsync();
      let sound = feedSoundsRef.current[newsId];
      if (!sound) {
        const { sound: newSound } = await Audio.Sound.createAsync(
          { uri: url },
          { shouldPlay: true }
        );
        feedSoundsRef.current[newsId] = newSound;
        newSound.setOnPlaybackStatusUpdate((status: any) => {
          if (status.didJustFinish) setPlayingVoiceId(null);
        });
      } else {
        await sound.replayAsync();
      }
      setPlayingVoiceId(newsId);
    } catch (err) {
      console.error("Voice error:", err);
    }
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    await dispatch(deleteContent(itemToDelete));
    setDeleteModalVisible(false);
    setItemToDelete(null);
    if (selectedPost?._id === itemToDelete) setSelectedPostId(null);
  };

  const handleAddDetailComment = () => {
    if (!detailCommentText.trim() || !selectedPost?._id) return;
    dispatch(
      addFeedComment({ contentId: selectedPost._id, text: detailCommentText.trim() })
    );
    setDetailCommentText("");
    Keyboard.dismiss();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.divider }]}>
        <TouchableOpacity
          style={[styles.backButton, { backgroundColor: colors.inputBackground }]}
          onPress={() => (selectedPost ? setSelectedPostId(null) : router.back())}
        >
          <ArrowLeft color={colors.text} size={22} />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <AppText type="bold" style={[styles.headerTitle, { color: colors.text }]}>
            {selectedPost ? "Discussion" : familyName || "News Feed"}
          </AppText>
          {!selectedPost && (
            <AppText style={[styles.headerSub, { color: colors.textMuted }]}>Latest Circle Updates</AppText>
          )}
        </View>
        <View style={{ width: 44 }} />
      </View>

      {!selectedPost ? (
        <FlatList
          data={news ?? []}
          keyExtractor={(item) => item._id}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() =>
                dispatch(fetchFamilyFeed({ familyId: familyId as string, type: "news" }))
              }
              tintColor={colors.primary}
            />
          }
          renderItem={({ item }) => (
            <NewsItem
              item={item}
              userId={user?._id}
              isOwner={isOwner}
              familyId={familyId}
              playingVoiceId={playingVoiceId}
              onPlayVoice={playFeedVoice}
              onStopVoice={() => setPlayingVoiceId(null)}
              onLike={(id: string) =>
                dispatch(toggleFeedReaction({ contentId: id, type: "like", userId: user?._id! }))
              }
              onComment={(id: string, text: string) =>
                dispatch(addFeedComment({ contentId: id, text }))
              }
              onDelete={(id: string) => {
                setItemToDelete(id);
                setDeleteModalVisible(true);
              }}
              onViewComments={(post: FeedContent) => setSelectedPostId(post._id)}
              onZoomImage={(url: string) => setZoomImage(url)}
            />
          )}
          contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
          ListEmptyComponent={
            loading ? null : (
              <View style={styles.emptyState}>
                <MessageCircle size={48} color={colors.border} />
                <AppText style={[styles.emptyStateText, { color: colors.textMuted }]}>
                  Silence in the circle. Start a conversation!
                </AppText>
              </View>
            )
          }
        />
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 120 }}
          >
            <NewsItem
              item={selectedPost}
              userId={user?._id}
              isOwner={isOwner}
              familyId={familyId}
              playingVoiceId={playingVoiceId}
              onPlayVoice={playFeedVoice}
              onStopVoice={() => setPlayingVoiceId(null)}
              onLike={(id: string) =>
                dispatch(toggleFeedReaction({ contentId: id, type: "like", userId: user?._id! }))
              }
              onComment={(id: string, text: string) =>
                dispatch(addFeedComment({ contentId: id, text }))
              }
              onDelete={(id: string) => {
                setItemToDelete(id);
                setDeleteModalVisible(true);
              }}
              onViewComments={() => {}}
              onZoomImage={(url: string) => setZoomImage(url)}
            />
            <View style={styles.commentSectionHeader}>
              <AppText type="bold" style={{ fontSize: 16, color: colors.text }}>
                Comments ({selectedPost.comments?.filter((c: any) => !c.isDeleted).length ?? 0})
              </AppText>
            </View>
            {selectedPost.comments?.filter((c: any) => !c.isDeleted).map((c: any, i: number) => (
              <View key={i} style={styles.fullCommentItem}>
                <View style={[styles.detailCommentBubble, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <AppText type="bold" style={[styles.detailCommentAuthor, { color: colors.text }]}>
                    {c?.author?.firstName ?? "User"}
                  </AppText>
                  <AppText style={[styles.detailCommentText, { color: colors.text }]}>
                    {c?.text ?? ""}
                  </AppText>
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={[styles.stickyCommentInput, { backgroundColor: colors.card, borderTopColor: colors.divider }]}>
            <TextInput
              style={[styles.detailInput, { backgroundColor: colors.inputBackground, color: colors.text }]}
              placeholder="Write a response..."
              placeholderTextColor={colors.placeholder}
              value={detailCommentText}
              onChangeText={setDetailCommentText}
              multiline
              maxLength={300}
            />
            <TouchableOpacity
              onPress={handleAddDetailComment}
              disabled={!detailCommentText.trim()}
              style={[
                styles.sendIconBtn,
                { backgroundColor: colors.primary, opacity: detailCommentText.trim() ? 1 : 0.4 },
              ]}
            >
              <Send size={20} color={colors.primaryText} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* ZOOM & DELETE MODALS (UNTOUCHED LOGIC, UPDATED STYLES) */}
      <Modal visible={!!zoomImage} transparent animationType="fade">
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            style={styles.zoomCloseArea}
            onPress={() => setZoomImage(null)}
          />
          <Image
            source={{ uri: zoomImage || "" }}
            style={styles.zoomedImage}
            contentFit="contain"
          />
          <TouchableOpacity
            style={styles.zoomCloseButton}
            onPress={() => setZoomImage(null)}
          >
            <X color="#FFF" size={28} />
          </TouchableOpacity>
        </View>
      </Modal>

      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.deleteModal, { backgroundColor: colors.modalBackground }]}>
            <AlertTriangle
              color={colors.danger}
              size={40}
              style={{ alignSelf: "center", marginBottom: 12 }}
            />
            <AppText type="bold" style={[styles.modalTitle, { color: colors.text }]}>
              Delete Post?
            </AppText>
            <AppText style={[styles.modalSub, { color: colors.textMuted }]}>
              This will remove the update from the family sanctuary forever.
            </AppText>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: colors.inputBackground }]}
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText type="bold" style={{ color: colors.text }}>Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, { backgroundColor: colors.danger }]}
                onPress={confirmDelete}
              >
                <AppText type="bold" style={{ color: "#FFF" }}>
                  Delete
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {!selectedPost && (
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: colors.primary, shadowColor: colors.text }]}
          activeOpacity={0.9}
          onPress={() =>
            router.push({
              pathname: "/(routers)/family/news/CreateNewsPage",
              params: { familyId },
            })
          }
        >
          <Plus color={colors.primaryText} size={32} />
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => {
  return {
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitleContainer: { alignItems: "center" },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17 },
  headerSub: { fontSize: 11, marginTop: 1 },
  newsCard: {
    borderRadius: 24,
    marginBottom: 20,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
  },
  authorSection: { flexDirection: "row", alignItems: "center" },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  authorName: { fontSize: 15 },
  dateText: { fontSize: 11, marginTop: 2 },
  headerActions: { flexDirection: "row", alignItems: "center" },
  editBtn: { padding: 8 },
  trashBtn: { padding: 8 },
  cardImage: { width: "100%", height: 280 },
  cardContentBody: { padding: 16 },
  title: { fontSize: 18, marginBottom: 8, lineHeight: 24 },
  content: { fontSize: 15, lineHeight: 24 },
  seeMore: { fontWeight: "800", marginTop: 8 },
  voiceBtn: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    marginTop: 16,
    borderWidth: 1,
  },
  voiceIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: { height: 1, marginVertical: 20 },
  interactionBar: { flexDirection: "row", alignItems: "center", gap: 10 },
  interactionText: { marginLeft: 6, fontSize: 14 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 100,
    gap: 4,
  },
  commentsPreview: {
    borderRadius: 20,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
  },
  viewAllText: { fontSize: 13, fontWeight: "800", marginTop: 10 },
  commentItem: { flexDirection: "row", marginBottom: 6 },
  commentAuthor: { fontSize: 13, marginRight: 6 },
  commentText: { fontSize: 13, flex: 1 },
  commentInputContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 16,
    marginTop: 16,
    borderTopWidth: 1,
  },
  commentInput: {
    flex: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 10,
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 96,
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 6,
  },
  commentSectionHeader: { paddingHorizontal: 20, paddingVertical: 20 },
  fullCommentItem: { paddingHorizontal: 20, marginBottom: 12 },
  detailCommentBubble: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
  },
  detailCommentAuthor: { fontSize: 13, marginBottom: 4 },
  detailCommentText: { fontSize: 14, lineHeight: 20 },
  stickyCommentInput: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderTopWidth: 1,
    paddingBottom: Platform.OS === "ios" ? 34 : 16,
  },
  detailInput: {
    flex: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    maxHeight: 100,
    marginRight: 12,
  },
  sendIconBtn: {
    width: 50,
    height: 50,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  deleteModal: {
    borderRadius: 32,
    padding: 24,
    alignItems: "center",
  },
  modalTitle: { fontSize: 20, marginBottom: 8 },
  modalSub: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 24,
  },
  modalActions: { flexDirection: "row", gap: 12 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: "center",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: 100,
    paddingHorizontal: 40,
  },
  emptyStateText: {
    fontSize: 15,
    textAlign: "center",
    marginTop: 16,
    lineHeight: 22,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.95)",
    justifyContent: "center",
    alignItems: "center",
  },
  zoomCloseArea: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  zoomedImage: { width: "100%", height: "80%" },
  zoomCloseButton: {
    position: "absolute",
    top: 60,
    right: 20,
    width: 50,
    height: 50,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
};
});
