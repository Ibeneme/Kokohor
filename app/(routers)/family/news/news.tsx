import { fullName } from "@/src/utils/personName";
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
      <View className="rounded-[24px] mb-5 border bg-card border-border">
        {/* AUTHOR HEADER */}
        <View className="flex-row items-center justify-between p-4">
          <TouchableOpacity
            className="flex-row items-center"
            onPress={() =>
              item?.author?._id &&
              router.push(`/profile/profile?id=${item.author._id}`)
            }
          >
            <View className="w-10.5 h-10.5 rounded-[14px] items-center justify-center mr-3 bg-primary">
              <AppText type="bold" className="text-primary-text text-[16px]">
                {item?.author?.firstName?.[0] ?? "?"}
              </AppText>
            </View>
            <View>
              <AppText type="bold" className="text-[15px] text-text">
                {`${item?.author?.firstName ?? ""} ${
                  item?.author?.lastName ?? ""
                }`}
              </AppText>
              <AppText className="text-[11px] mt-0.5 text-text-muted">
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
            <View className="flex-row items-center">
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: "/(routers)/family/news/EditNewsPage",
                    params: { newsId: item._id, familyId },
                  })
                }
                className="p-2"
              >
                <Edit size={16} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onDelete(item._id)}
                className="p-2"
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
              className="w-full h-70 bg-input-background"
              contentFit="cover"
              transition={300}
            />
          </TouchableOpacity>
        )}

        <View className="p-4">
          <AppText type="bold" className="text-[18px] mb-2 leading-[24px] text-text">
            {item?.title ?? "Untitled Update"}
          </AppText>
          <AppText className="text-[15px] leading-[24px] text-text">{displayContent}</AppText>

          {isLongText && (
            <TouchableOpacity onPress={() => setExpanded(!expanded)}>
              <AppText className="font-extrabold mt-2 text-primary">
                {expanded ? "Read Less" : "Read More"}
              </AppText>
            </TouchableOpacity>
          )}

          {item?.voiceNote?.url && (
            <TouchableOpacity
              className="flex-row items-center p-3.5 rounded-[16px] mt-4 border"
              style={[{ backgroundColor: colors.primary + "14", borderColor: colors.primary + "33" }, playingVoiceId === item._id && { backgroundColor: colors.primary, borderColor: colors.primary }]}
              onPress={() =>
                playingVoiceId === item._id
                  ? onStopVoice()
                  : onPlayVoice(item._id, item.voiceNote.url)
              }
            >
              <View className="w-9 h-9 rounded-[12px] items-center justify-center bg-card">
                {playingVoiceId === item._id ? (
                  <Pause size={18} color={colors.text} />
                ) : (
                  <Play size={18} color={colors.text} />
                )}
              </View>
              <View className="flex-1 ml-3">
                <AppText type="bold" className="text-[13px] text-text">
                  Voice Update
                </AppText>
                <AppText className="text-[11px] text-text-muted">
                  {playingVoiceId === item._id ? "Playing..." : "Tap to listen"}
                </AppText>
              </View>
              <Volume2 size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}

          <View className="h-px my-5 bg-divider" />

          {/* INTERACTIONS */}
          <View className="flex-row items-center gap-2.5">
            <TouchableOpacity
              className="flex-row items-center py-2.5 px-4.5 rounded-[100px] gap-1 bg-input-background"
              style={[isLiked && { backgroundColor: colors.danger + "26" }]}
              onPress={() => onLike(item._id)}
            >
              <Heart
                size={20}
                color={isLiked ? colors.danger : colors.text}
                fill={isLiked ? colors.danger : "transparent"}
              />
              <AppText type="bold" className="ml-1.5 text-[14px] text-text">
                {likeCount}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center py-2.5 px-4.5 rounded-[100px] gap-1 bg-input-background"
              onPress={() => setShowInput((prev) => !prev)}
            >
              <MessageCircle size={20} color={colors.text} />
              <AppText type="bold" className="ml-1.5 text-[14px] text-text">
                {visibleComments.length}
              </AppText>
            </TouchableOpacity>
          </View>

          {/* COMMENTS PREVIEW */}
          {visibleComments.length > 0 && (
            <View className="rounded-[20px] p-4 mt-4 border bg-input-background border-border">
              {visibleComments.slice(-2).map((comment: any, idx: number) => (
                <View key={idx} className="flex-row mb-1.5">
                  <AppText type="bold" className="text-[13px] mr-1.5 text-text">
                    {fullName(comment?.author, "User")}
                  </AppText>
                  <AppText className="text-[13px] flex-1 text-text-muted" numberOfLines={1}>
                    {comment?.text ?? ""}
                  </AppText>
                </View>
              ))}
              {visibleComments.length > 2 && (
                <TouchableOpacity onPress={() => onViewComments(item)}>
                  <AppText className="text-[13px] font-extrabold mt-2.5 text-text">
                    View all {visibleComments.length} responses
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          {showInput && (
            <View className="flex-row items-center pt-4 mt-4 border-t border-t-divider">
              <TextInput
                className="flex-1 rounded-[14px] px-4 py-2.5 mr-2.5 text-[14px] bg-input-background text-text"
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
                className={`w-11 h-11 rounded-[14px] items-center justify-center bg-primary ${commentText.trim() ? "opacity-100" : "opacity-40"}`}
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
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-4 py-3.5 border-b bg-surface border-b-divider">
        <TouchableOpacity
          className="w-11 h-11 rounded-[14px] items-center justify-center bg-input-background"
          onPress={() => (selectedPost ? setSelectedPostId(null) : router.back())}
        >
          <ArrowLeft color={colors.text} size={22} />
        </TouchableOpacity>
        <View className="items-center">
          <AppText type="bold" className="text-[17px] text-text">
            {selectedPost ? "Discussion" : familyName || "News Feed"}
          </AppText>
          {!selectedPost && (
            <AppText className="text-[11px] mt-px text-text-muted">Latest Circle Updates</AppText>
          )}
        </View>
        <View className="w-11" />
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
          contentContainerClassName="p-4 pb-30"
          ListEmptyComponent={
            loading ? null : (
              <View className="items-center justify-center mt-25 px-10">
                <MessageCircle size={48} color={colors.border} />
                <AppText className="text-[15px] text-center mt-4 leading-[22px] text-text-muted">
                  Silence in the circle. Start a conversation!
                </AppText>
              </View>
            )
          }
        />
      ) : (
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerClassName="pb-30"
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
            <View className="px-5 py-5">
              <AppText type="bold" className="text-[16px] text-text">
                Comments ({selectedPost.comments?.filter((c: any) => !c.isDeleted).length ?? 0})
              </AppText>
            </View>
            {selectedPost.comments?.filter((c: any) => !c.isDeleted).map((c: any, i: number) => (
              <View key={i} className="px-5 mb-3">
                <View className="p-4 rounded-[20px] border bg-card border-border">
                  <AppText type="bold" className="text-[13px] mb-1 text-text">
                    {fullName(c?.author, "User")}
                  </AppText>
                  <AppText className="text-[14px] leading-[20px] text-text">
                    {c?.text ?? ""}
                  </AppText>
                </View>
              </View>
            ))}
          </ScrollView>
          <View className="flex-row items-center p-4 border-t pb-4 ios:pb-8.5 bg-card border-t-divider">
            <TextInput
              className="flex-1 rounded-[16px] px-4 py-3 text-[15px] max-h-25 mr-3 bg-input-background text-text"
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
              className={`w-12.5 h-12.5 rounded-[18px] items-center justify-center bg-primary ${detailCommentText.trim() ? "opacity-100" : "opacity-40"}`}
            >
              <Send size={20} color={colors.primaryText} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* ZOOM & DELETE MODALS (UNTOUCHED LOGIC, UPDATED STYLES) */}
      <Modal visible={!!zoomImage} transparent animationType="fade">
        <View className="flex-1 bg-[rgba(0,0,0,0.95)] justify-center items-center">
          <TouchableOpacity
            className="absolute top-0 bottom-0 left-0 right-0"
            onPress={() => setZoomImage(null)}
          />
          <Image
            source={{ uri: zoomImage || "" }}
            className="w-full h-[80%]"
            contentFit="contain"
          />
          <TouchableOpacity
            className="absolute top-15 right-5 w-12.5 h-12.5 bg-[rgba(255,255,255,0.1)] rounded-[25px] items-center justify-center"
            onPress={() => setZoomImage(null)}
          >
            <X color="#FFF" size={28} />
          </TouchableOpacity>
        </View>
      </Modal>

      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View className="flex-1 justify-center p-6 bg-overlay">
          <View className="rounded-[32px] p-6 items-center bg-modal-background">
            <AlertTriangle
              color={colors.danger}
              size={40}
              style={{ alignSelf: "center", marginBottom: 12 }}
            />
            <AppText type="bold" className="text-[20px] mb-2 text-text">
              Delete Post?
            </AppText>
            <AppText className="text-[14px] text-center leading-[22px] mb-6 text-text-muted">
              This will remove the update from the family sanctuary forever.
            </AppText>
            <View className="flex-row gap-3">
              <TouchableOpacity
                className="flex-1 py-4 rounded-[16px] items-center bg-input-background"
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText type="bold" className="text-text">Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 py-4 rounded-[16px] items-center bg-danger"
                onPress={confirmDelete}
              >
                <AppText type="bold" className="text-white">
                  Delete
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {!selectedPost && (
        <TouchableOpacity
          className="absolute right-5 bottom-24 w-16 h-16 rounded-[22px] items-center justify-center bg-primary"
          style={{ shadowColor: colors.text }}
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
