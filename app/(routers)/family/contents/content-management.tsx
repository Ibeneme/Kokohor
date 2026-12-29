import { contentTypeNoun } from "@/src/utils/familyModules";
import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Keyboard,
  StatusBar,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  ChevronLeft,
  Plus,
  Edit3,
  Trash2,
  Heart,
  MessageCircle,
  Search,
  X,
  Send,
  UserCircle2,
  User,
  VideoOff,
  Video as VideoIcon,
  Image as ImageIcon,
  Play,
} from "lucide-react-native";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import { WebView } from "react-native-webview";

import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { ThemeColors } from "@/src/theme/tokens";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchFamilyContent,
  deleteFamilyContent,
  likeFamilyContent,
  addFamilyContentComment,
  toggleLikeOptimistic,
} from "@/src/redux/slices/familyContentSlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";

import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
interface ContentListPalette {
  background: string;
  surface: string;
  card: string;
  inputBackground: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  placeholder: string;
  primary: string;
  primaryText: string;
  danger: string;
  dangerBg: string;
  overlay: string;
}

// Maps the screen's palette onto the active theme's tokens.
const buildContentListPalette = (colors: ThemeColors): ContentListPalette => ({
  background: colors.background,
  surface: colors.surface,
  card: colors.card,
  inputBackground: colors.inputBackground,
  border: colors.border,
  text: colors.text,
  textSecondary: colors.textSecondary,
  textMuted: colors.textMuted,
  placeholder: colors.placeholder,
  primary: colors.primary,
  primaryText: colors.primaryText,
  danger: colors.danger,
  dangerBg: colors.dangerSoft,
  overlay: colors.overlay,
});

// Helper function to extract raw video link string or null
const extractRawVideoUrl = (item: any): string => {
  return (
    item?.videoUrl ||
    item?.video?.url ||
    (typeof item?.video === "string" ? item.video : "") ||
    item?.videoLink ||
    ""
  );
};

// Helper function to validate URL format
const validateVideoUrl = (possibleUrl: string): string | null => {
  if (!possibleUrl || typeof possibleUrl !== "string") return null;

  try {
    const parsed = new URL(possibleUrl);
    const validProtocol =
      parsed.protocol === "http:" || parsed.protocol === "https:";
    return validProtocol ? possibleUrl : null;
  } catch {
    return null;
  }
};

// Helper to check if a URL is YouTube and convert it to an embed URL
const getYouTubeEmbedUrl = (url: string): string | null => {
  if (!url) return null;

  const ytRegex =
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
  const match = url.match(ytRegex);

  if (match && match[1]) {
    return `https://www.youtube.com/embed/${match[1]}?autoplay=1&rel=0`;
  }
  return null;
};

// Component for native video playback (mp4, mov, etc.)
const DirectVideoPlayer = ({
  videoUrl,
}: {
  videoUrl: string;
}) => {
  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = false;
  });

  return (
    <View className="w-full h-55 rounded-[12px] mt-1.5 overflow-hidden bg-black">
      <VideoView
        player={player}
        style={{ width: "100%", height: "100%" }}
        allowsFullscreen
        allowsPictureInPicture
      />
    </View>
  );
};

export default function ContentListScreen() {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors, isDark } = useTheme();

  const palette = useMemo(() => buildContentListPalette(colors), [colors]);

  const {
    familyId,
    contentType: rawType,
    contentTypes: rawTypes,
    addTypes: rawAddTypes,
    title: rawTitle,
    isOwner,
  } = useLocalSearchParams<{
    familyId: string;
    contentType: string;
    contentTypes?: string;
    addTypes?: string;
    title?: string;
    isOwner: string;
  }>();

  const contentType = (rawType as string) || "History";
  // A module can hold several entry types ("Our Village & Traditions").
  const listTypes = useMemo(() => {
    const parsed = String(rawTypes || "").split(",").map((t) => t.trim()).filter(Boolean);
    return parsed.length ? parsed : [contentType];
  }, [rawTypes, contentType]);
  const addTypes = useMemo(() => {
    const parsed = String(rawAddTypes || "").split(",").map((t) => t.trim()).filter(Boolean);
    return parsed.length ? parsed : listTypes;
  }, [rawAddTypes, listTypes]);
  const fetchType = listTypes.join(",");
  const screenTitle = (rawTitle as string) || contentType;
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  // Family owner: can moderate (delete) any entry. Editing is creator-only
  // (the server enforces both — see routes/kokohor/familyContent.js).
  const isFamilyOwner = isOwner === "true";

  const { contents, loading } = useSelector((s: RootState) => s.familyContent);
  const { user } = useSelector((state: RootState) => state.user);

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [expandedComments, setExpandedComments] = useState<
    Record<string, boolean>
  >({});
  const [expandedDescriptions, setExpandedDescriptions] = useState<
    Record<string, boolean>
  >({});
  const [activeMediaTab, setActiveMediaTab] = useState<
    Record<string, "video" | "picture">
  >({});
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [selectedZoomImage, setSelectedZoomImage] = useState<string | null>(
    null,
  );

  // State for Fullscreen YouTube WebView Modal
  const [activeYouTubeUrl, setActiveYouTubeUrl] = useState<string | null>(null);

  const isPatriarch = contentType === "Patriarch";
  const isResolution = contentType === "Resolution";
  const showPhotos = !["Key Date", "Task"].includes(contentType);

  useFocusEffect(
    useCallback(() => {
      if (familyId && fetchType) {
        dispatch(fetchFamilyContent({ familyId, type: fetchType }));
      }
    }, [familyId, fetchType, dispatch]),
  );

  useEffect(() => {
    dispatch(fetchUserProfile());
  }, [dispatch]);

  const filteredContents = useMemo(() => {
    // The slice is shared by every content module — only show this type.
    let result = (contents || []).filter(
      (item: any) =>
        !item?.contentType ||
        (listTypes.includes(item.contentType) &&
          (!typeFilter || item.contentType === typeFilter)),
    );
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (item) =>
          item?.title?.toLowerCase().includes(q) ||
          item?.description?.toLowerCase().includes(q),
      );
    }
    return result;
  }, [contents, searchQuery, listTypes, typeFilter]);

  const handleLike = (id: string) => {
    if (!user?._id) return;
    dispatch(toggleLikeOptimistic({ id, userId: user._id }));
    dispatch(likeFamilyContent(id));
  };

  const handleSendComment = (id: string) => {
    if (!commentText.trim()) return;
    dispatch(addFamilyContentComment({ id, text: commentText.trim() }));
    setCommentText("");
    setActiveCommentId(null);
    setExpandedComments((prev) => ({ ...prev, [id]: true }));
    Keyboard.dismiss();
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;
    const id = itemToDelete;
    setDeleteModalVisible(false);
    setItemToDelete(null);
    try {
      await dispatch(deleteFamilyContent(id)).unwrap();
    } catch (e: any) {
      appAlert("Couldn't delete", typeof e === "string" ? e : "Please try again.");
    }
  };

  const openItem = (item: any, mode: "view" | "edit") =>
    router.push({
      pathname: "/family/contents/content-form",
      params: {
        familyId,
        contentType: item?.contentType || contentType,
        mode,
        itemId: item._id,
      },
    });

  const addEntry = (type: string) =>
    router.push({
      pathname: "/family/contents/content-form",
      params: { familyId, contentType: type, mode: "add" },
    });

  const handleAdd = () => {
    if (typeFilter) return addEntry(typeFilter);
    if (addTypes.length <= 1) return addEntry(addTypes[0] || contentType);
    appAlert("Add to " + screenTitle, "What would you like to add?", [
      ...addTypes.map((t) => ({
        text: contentTypeNoun(t),
        onPress: () => addEntry(t),
      })),
      { text: "Cancel", style: "cancel" as const },
    ]);
  };

  const renderVideoSection = (rawUrl: string) => {
    const validUrl = validateVideoUrl(rawUrl);
    if (!validUrl) {
      return (
        <View className="flex-row items-center bg-danger-soft rounded-[10px] p-3 mt-1.5 gap-2">
          <VideoOff size={18} color={palette.danger} />
          <AppText className="text-danger text-[13px] font-semibold">
            Video link not valid
          </AppText>
        </View>
      );
    }

    const ytEmbedUrl = getYouTubeEmbedUrl(validUrl);

    if (ytEmbedUrl) {
      return (
        <View className="flex-row items-center justify-between bg-danger-soft border border-danger rounded-[12px] p-3 mt-1.5">
          <View className="flex-row items-center gap-2">
            <VideoIcon size={20} color="#FF0000" />
            <AppText type="bold" className="text-[13px] text-danger">
              YouTube Video Available
            </AppText>
          </View>
          <TouchableOpacity
            className="flex-row items-center bg-[#DC2626] py-2 px-3 rounded-[8px] gap-1.5"
            onPress={() => setActiveYouTubeUrl(ytEmbedUrl)}
          >
            <Play size={14} color="#FFFFFF" fill="#FFFFFF" />
            <AppText type="bold" className="text-white text-[12px]">
              Watch Video
            </AppText>
          </TouchableOpacity>
        </View>
      );
    }

    return <DirectVideoPlayer videoUrl={validUrl} />;
  };

  const renderItem = ({ item }: { item: any }) => {
    const isLiked =
      Array.isArray(item?.likes) && item.likes.includes(user?._id);
    const isCommExpanded = expandedComments[item._id];
    const isDescExpanded = expandedDescriptions[item._id];
    const comments = item?.comments || [];
    const displayComments = isCommExpanded ? comments : comments.slice(-2);
    const firstImg = item?.images?.[0]?.url;
    const showThumbnail = Boolean(showPhotos && firstImg);

    const rawVideoUrl = extractRawVideoUrl(item);
    const hasVideoKey = Boolean(rawVideoUrl);

    const currentTab = activeMediaTab[item._id] || "video";
    const hasBothMedia = hasVideoKey && showThumbnail;

    return (
      <View className="bg-card rounded-[16px] p-4 mb-4 border border-border">
        {/* AUTHOR HEADER SECTION */}
        <View className="flex-row items-center mb-[15px] border-b border-b-border pb-3 justify-between">
          <View className="flex-row">
            <View className="mr-2.5">
              {item.creator?.profilePicture ? (
                <Image
                  source={{ uri: item.creator.profilePicture }}
                  className="w-9.5 h-9.5 rounded-[12px] bg-input-background"
                  transition={200}
                />
              ) : (
                <View className="w-9.5 h-9.5 rounded-[12px] bg-input-background items-center justify-center border border-border">
                  <User color={palette.textMuted} size={20} />
                </View>
              )}
            </View>

            <View>
              <AppText type="bold" className="text-[14px] text-text">
                {item.creator?.firstName} {item.creator?.lastName}
              </AppText>
              <AppText className="text-[11px] text-text-muted">
                Posted {new Date(item.createdAt).toLocaleDateString()}
              </AppText>
            </View>
          </View>

          {(item.isOwner || isFamilyOwner) && (
            <View className="flex-row items-center">
              {item.isOwner && (
                <TouchableOpacity onPress={() => openItem(item, "edit")} hitSlop={8}>
                  <Edit3
                    size={18}
                    color={palette.textMuted}
                    style={{ marginRight: 16 }}
                  />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                hitSlop={8}
                onPress={() => {
                  setItemToDelete(item._id);
                  setDeleteModalVisible(true);
                }}
              >
                <Trash2 size={18} color={palette.danger} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <TouchableOpacity
          className="mb-2.5 flex-row justify-between"
          activeOpacity={0.7}
          onPress={() => openItem(item, "view")}
        >
          <View className="flex-1">
            <AppText className="text-[9px] text-primary font-extrabold tracking-[1px] mb-0.5">
              {listTypes.length > 1
                ? contentTypeNoun(item?.contentType).toUpperCase()
                : isPatriarch
                  ? "PATRIARCH NAME"
                  : isResolution
                    ? "RESOLUTION"
                    : "ENTRY TITLE"}
            </AppText>
            <View className="flex-row items-center flex-wrap gap-2">
              <AppText type="bold" className="text-[18px] text-text">
                {item?.title || "Untitled"}
              </AppText>
              {isResolution && !!item?.metadata?.resolutionStatus && (
                <View
                  className="px-2 py-0.5 rounded-[8px]"
                  style={{ backgroundColor: palette.inputBackground }}
                >
                  <AppText className="text-[11px]" style={{ color: palette.textMuted }}>
                    {item.metadata.resolutionStatus}
                  </AppText>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>

        <View className="mb-2">
          <AppText
            numberOfLines={isDescExpanded ? undefined : 3}
            className="text-text-secondary leading-[22px] text-[15px]"
          >
            {item?.description || "No description provided."}
          </AppText>
          {item?.description && item.description.length > 120 && (
            <TouchableOpacity
              onPress={() =>
                setExpandedDescriptions((prev) => ({
                  ...prev,
                  [item._id]: !isDescExpanded,
                }))
              }
            >
              <AppText className="text-primary font-bold text-[14px] mt-1">
                {isDescExpanded ? "Show Less" : "Read More..."}
              </AppText>
            </TouchableOpacity>
          )}
        </View>

        {/* MEDIA TOGGLE SWITCH */}
        {hasBothMedia && (
          <View className="flex-row bg-input-background rounded-[10px] p-1 mt-2.5 mb-2 gap-1">
            <TouchableOpacity
              className={`flex-1 flex-row items-center justify-center py-2 rounded-[8px] gap-1.5 ${currentTab === "video" ? "bg-primary" : ""}`}
              onPress={() =>
                setActiveMediaTab((prev) => ({ ...prev, [item._id]: "video" }))
              }
            >
              <VideoIcon
                size={16}
                color={
                  currentTab === "video"
                    ? palette.primaryText
                    : palette.textMuted
                }
              />
              <AppText
                type="bold"
                className={`text-[13px] ${currentTab === "video" ? "text-primary-text" : "text-text-muted"}`}
              >
                Video
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className={`flex-1 flex-row items-center justify-center py-2 rounded-[8px] gap-1.5 ${currentTab === "picture" ? "bg-primary" : ""}`}
              onPress={() =>
                setActiveMediaTab((prev) => ({
                  ...prev,
                  [item._id]: "picture",
                }))
              }
            >
              <ImageIcon
                size={16}
                color={
                  currentTab === "picture"
                    ? palette.primaryText
                    : palette.textMuted
                }
              />
              <AppText
                type="bold"
                className={`text-[13px] ${currentTab === "picture" ? "text-primary-text" : "text-text-muted"}`}
              >
                Picture
              </AppText>
            </TouchableOpacity>
          </View>
        )}

        {/* MEDIA DISPLAY */}
        {hasBothMedia ? (
          currentTab === "video" ? (
            renderVideoSection(rawVideoUrl)
          ) : (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => setSelectedZoomImage(firstImg)}
            >
              <Image
                source={{ uri: firstImg }}
                className="w-full h-55 rounded-[12px] mt-1.5 bg-input-background"
                contentFit="cover"
                transition={300}
              />
            </TouchableOpacity>
          )
        ) : (
          <>
            {hasVideoKey && renderVideoSection(rawVideoUrl)}
            {showThumbnail && !hasVideoKey && (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setSelectedZoomImage(firstImg)}
              >
                <Image
                  source={{ uri: firstImg }}
                  className="w-full h-55 rounded-[12px] mt-1.5 bg-input-background"
                  contentFit="cover"
                  transition={300}
                />
              </TouchableOpacity>
            )}
          </>
        )}

        <View className="mt-3">
          <View className="flex-row pt-3 border-t border-t-border">
            <TouchableOpacity
              className="flex-row items-center mr-6"
              onPress={() => handleLike(item._id)}
            >
              <Heart
                size={20}
                color={isLiked ? palette.danger : palette.textMuted}
                fill={isLiked ? palette.danger : "transparent"}
              />
              <AppText
                className="ml-1.5 text-[14px] text-text-muted font-semibold"
                style={[isLiked && { color: palette.danger }]}
              >
                {item?.likes?.length || 0}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              className="flex-row items-center mr-6"
              onPress={() =>
                setActiveCommentId(
                  activeCommentId === item._id ? null : item._id,
                )
              }
            >
              <MessageCircle size={20} color={palette.textMuted} />
              <AppText className="ml-1.5 text-[14px] text-text-muted font-semibold">{comments.length}</AppText>
            </TouchableOpacity>
          </View>

          {comments.length > 0 && (
            <View className="bg-input-background p-2.5 rounded-[10px] mt-2.5">
              {displayComments.map((comm: any, index: number) => (
                <View key={comm?._id || index} className="flex-row mb-1">
                  <AppText type="bold" className="text-[13px] mr-1 text-text">
                    {comm?.user?.firstName || "Member"}:
                  </AppText>
                  <AppText className="text-[13px] text-text-secondary flex-1">{comm?.text}</AppText>
                </View>
              ))}
              {comments.length > 2 && (
                <TouchableOpacity
                  onPress={() =>
                    setExpandedComments((prev) => ({
                      ...prev,
                      [item._id]: !isCommExpanded,
                    }))
                  }
                >
                  <AppText className="text-text-muted text-[12px] mt-1 font-semibold">
                    {isCommExpanded
                      ? "Show fewer"
                      : `View all ${comments.length} comments`}
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          {activeCommentId === item._id && (
            <View className="flex-row items-center bg-input-background rounded-[20px] px-3 mt-2.5">
              <TextInput
                className="flex-1 py-2 text-[14px] text-text"
                placeholder="Add a comment..."
                placeholderTextColor={palette.placeholder}
                value={commentText}
                onChangeText={setCommentText}
                multiline
              />
              <TouchableOpacity onPress={() => handleSendComment(item._id)}>
                <Send size={20} color={palette.primary} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor={palette.surface}
      />
      <View className="flex-row items-center justify-between px-4 py-3 bg-surface border-b border-b-border">
        <TouchableOpacity onPress={() => router.back()}>
          <ChevronLeft size={28} color={palette.text} />
        </TouchableOpacity>
        {!isSearchActive ? (
          <>
            <AppText type="bold" className="text-[18px] text-text" numberOfLines={1}>
              {screenTitle}
            </AppText>
            <TouchableOpacity onPress={() => setIsSearchActive(true)}>
              <Search size={24} color={palette.text} />
            </TouchableOpacity>
          </>
        ) : (
          <View className="flex-1 flex-row items-center bg-input-background rounded-[10px] px-2.5 ml-2.5">
            <TextInput
              className="flex-1 h-10 text-[16px] text-text"
              placeholder="Search..."
              placeholderTextColor={palette.placeholder}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
            />
            <TouchableOpacity
              onPress={() => {
                setIsSearchActive(false);
                setSearchQuery("");
              }}
            >
              <X size={20} color={palette.textMuted} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {loading && contents.length === 0 ? (
        <View className="flex-1 justify-center items-center p-10">
          <ActivityIndicator size="large" color={palette.primary} />
        </View>
      ) : (
        <KeyboardAvoider>
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={filteredContents}
          renderItem={renderItem}
          keyExtractor={(item) => item._id}
          contentContainerClassName="p-4 pb-25"
          ListHeaderComponent={
            listTypes.length > 1 ? (
              <View className="flex-row flex-wrap gap-2 mb-3">
                {[null, ...listTypes].map((t) => {
                  const active = typeFilter === t;
                  return (
                    <TouchableOpacity
                      key={t || "all"}
                      onPress={() => setTypeFilter(t)}
                      className="px-3.5 py-[7px] rounded-[16px] border"
                      style={{ borderColor: active ? palette.primary : palette.border, backgroundColor: active ? palette.primary : "transparent" }}
                    >
                      <AppText
                        type="bold"
                        className="text-[12px]"
                        style={{ color: active ? palette.primaryText : palette.textMuted }}
                      >
                        {t ? contentTypeNoun(t) : "All"}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() =>
                dispatch(fetchFamilyContent({ familyId, type: fetchType }))
              }
              tintColor={palette.primary}
            />
          }
          ListEmptyComponent={
            <View className="flex-1 justify-center items-center p-10">
              <UserCircle2 size={64} color={palette.border} />
              <AppText className="mt-2.5 text-text-muted text-[16px]">No entries yet</AppText>
            </View>
          }
        />
        </KeyboardAvoider>
      )}
      <TouchableOpacity
        className="absolute bottom-24 right-6 bg-primary w-15 h-15 rounded-[30px] justify-center items-center"
        onPress={handleAdd}
      >
        <Plus size={32} color={palette.primaryText} />
      </TouchableOpacity>

      {/* FULLSCREEN YOUTUBE WEBVIEW MODAL */}
      <Modal
        visible={!!activeYouTubeUrl}
        animationType="slide"
        onRequestClose={() => setActiveYouTubeUrl(null)}
      >
        <SafeAreaView className="flex-1 bg-black pt-0">
          <View className="flex-row items-center justify-between px-4 py-3 bg-surface">
            <AppText type="bold" className="text-text text-[16px]">
              YouTube Video
            </AppText>
            <TouchableOpacity
              className="p-1"
              onPress={() => setActiveYouTubeUrl(null)}
            >
              <X size={24} color={palette.text} />
            </TouchableOpacity>
          </View>
          {activeYouTubeUrl && (
            <WebView
              style={{ flex: 1, backgroundColor: "#000000" }}
              source={{ uri: activeYouTubeUrl }}
              allowsFullscreenVideo
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              javaScriptEnabled
              domStorageEnabled
            />
          )}
        </SafeAreaView>
      </Modal>

      {/* IMAGE ZOOM MODAL */}
      <Modal
        visible={!!selectedZoomImage}
        transparent={true}
        animationType="fade"
      >
        <View className="flex-1 bg-[rgba(0,0,0,0.9)] justify-center items-center">
          <TouchableOpacity
            className="absolute inset-0"
            onPress={() => setSelectedZoomImage(null)}
          />
          <Image
            source={{ uri: selectedZoomImage || "" }}
            className="w-full h-[80%]"
            contentFit="contain"
          />
          <TouchableOpacity
            className="absolute top-15 right-5 p-2.5"
            onPress={() => setSelectedZoomImage(null)}
          >
            <X color="#FFF" size={32} />
          </TouchableOpacity>
        </View>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View className="flex-1 bg-overlay justify-center p-5">
          <View className="bg-card rounded-[20px] p-6 items-center border border-border">
            <AppText type="bold" className="text-[18px] mb-2.5 text-text">
              Delete Entry?
            </AppText>
            <AppText className="text-center text-text-muted mb-5">
              This will be permanently removed.
            </AppText>
            <View className="flex-row gap-2.5">
              <TouchableOpacity
                className="flex-1 p-3.5 items-center bg-input-background rounded-[10px]"
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText type="bold" style={{ color: palette.text }}>
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 p-3.5 items-center bg-danger rounded-[10px]"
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
    </SafeAreaView>
  );
}