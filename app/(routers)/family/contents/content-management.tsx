import { contentTypeNoun } from "@/src/utils/familyModules";
import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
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

const createStyles = (palette: ContentListPalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    headerTitle: { fontSize: 18, color: palette.text },
    searchWrapper: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: palette.inputBackground,
      borderRadius: 10,
      paddingHorizontal: 10,
      marginLeft: 10,
    },
    searchInput: {
      flex: 1,
      height: 40,
      fontSize: 16,
      color: palette.text,
    },
    card: {
      backgroundColor: palette.card,
      borderRadius: 16,
      padding: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: palette.border,
    },
    authorContainer: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 15,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      paddingBottom: 12,
      justifyContent: "space-between",
    },
    authorAvatar: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: palette.inputBackground,
    },
    authorName: { fontSize: 14, color: palette.text },
    datePosted: { fontSize: 11, color: palette.textMuted },
    cardHeader: {
      marginBottom: 10,
      flexDirection: "row",
      justifyContent: "space-between",
    },
    titleWithStatus: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    labelSmall: {
      fontSize: 9,
      color: palette.primary,
      fontWeight: "800",
      letterSpacing: 1,
      marginBottom: 2,
    },
    cardTitle: { fontSize: 18, color: palette.text },
    descriptionContainer: { marginBottom: 8 },
    cardDesc: { color: palette.textSecondary, lineHeight: 22, fontSize: 15 },
    readMoreText: {
      color: palette.primary,
      fontWeight: "700",
      fontSize: 14,
      marginTop: 4,
    },

    // TOGGLE CONTAINER
    toggleContainer: {
      flexDirection: "row",
      backgroundColor: palette.inputBackground,
      borderRadius: 10,
      padding: 4,
      marginTop: 10,
      marginBottom: 8,
      gap: 4,
    },
    toggleBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 8,
      borderRadius: 8,
      gap: 6,
    },
    toggleBtnActive: {
      backgroundColor: palette.primary,
    },
    toggleText: {
      fontSize: 13,
      color: palette.textMuted,
    },
    toggleTextActive: {
      color: palette.primaryText,
    },

    // YOUTUBE BANNER STYLES
    ytCardBanner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: palette.dangerBg,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 12,
      padding: 12,
      marginTop: 6,
    },
    ytBannerLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    ytBannerText: {
      fontSize: 13,
      color: palette.danger,
    },
    ytPlayBtn: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "#DC2626",
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 8,
      gap: 6,
    },
    ytPlayBtnText: {
      color: "#FFFFFF",
      fontSize: 12,
    },

    // FULLSCREEN MODAL STYLES
    fullscreenModalContainer: {
      flex: 1,
      backgroundColor: "#000000",
      paddingTop: 0,
    },
    fullscreenModalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: palette.surface,
    },
    fullscreenModalTitle: {
      color: palette.text,
      fontSize: 16,
    },
    fullscreenCloseBtn: {
      padding: 4,
    },
    fullscreenWebView: {
      flex: 1,
      backgroundColor: "#000000",
    },

    thumbnail: {
      width: "100%",
      height: 220,
      borderRadius: 12,
      marginTop: 6,
      backgroundColor: palette.inputBackground,
    },
    videoWrapper: {
      width: "100%",
      height: 220,
      borderRadius: 12,
      marginTop: 6,
      overflow: "hidden",
      backgroundColor: "#000000",
    },
    videoPlayer: {
      width: "100%",
      height: "100%",
    },
    invalidVideoBanner: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: palette.dangerBg,
      borderRadius: 10,
      padding: 12,
      marginTop: 6,
      gap: 8,
    },
    invalidVideoText: {
      color: palette.danger,
      fontSize: 13,
      fontWeight: "600",
    },
    actionIcons: { flexDirection: "row", alignItems: "center" },
    socialSection: { marginTop: 12 },
    socialBar: {
      flexDirection: "row",
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    socialBtn: { flexDirection: "row", alignItems: "center", marginRight: 24 },
    socialCount: {
      marginLeft: 6,
      fontSize: 14,
      color: palette.textMuted,
      fontWeight: "600",
    },
    commentContainer: {
      backgroundColor: palette.inputBackground,
      padding: 10,
      borderRadius: 10,
      marginTop: 10,
    },
    commentRow: { flexDirection: "row", marginBottom: 4 },
    commentUser: { fontSize: 13, marginRight: 4, color: palette.text },
    commentText: { fontSize: 13, color: palette.textSecondary, flex: 1 },
    viewAllText: {
      color: palette.textMuted,
      fontSize: 12,
      marginTop: 4,
      fontWeight: "600",
    },
    commentInputWrapper: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: palette.inputBackground,
      borderRadius: 20,
      paddingHorizontal: 12,
      marginTop: 10,
    },
    commentInput: {
      flex: 1,
      paddingVertical: 8,
      fontSize: 14,
      color: palette.text,
    },
    fab: {
      position: "absolute",
      bottom: 96,
      right: 24,
      backgroundColor: palette.primary,
      width: 60,
      height: 60,
      borderRadius: 30,
      justifyContent: "center",
      alignItems: "center",
    },
    centered: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 40,
    },
    emptyText: { marginTop: 10, color: palette.textMuted, fontSize: 16 },
    zoomOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.9)",
      justifyContent: "center",
      alignItems: "center",
    },
    zoomCloseArea: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
    zoomedImage: { width: "100%", height: "80%" },
    zoomCloseButton: { position: "absolute", top: 60, right: 20, padding: 10 },
    modalOverlay: {
      flex: 1,
      backgroundColor: palette.overlay,
      justifyContent: "center",
      padding: 20,
    },
    modalContent: {
      backgroundColor: palette.card,
      borderRadius: 20,
      padding: 24,
      alignItems: "center",
      borderWidth: 1,
      borderColor: palette.border,
    },
    modalTitle: { fontSize: 18, marginBottom: 10, color: palette.text },
    modalSub: {
      textAlign: "center",
      color: palette.textMuted,
      marginBottom: 20,
    },
    modalButtons: { flexDirection: "row", gap: 10 },
    cancelBtn: {
      flex: 1,
      padding: 14,
      alignItems: "center",
      backgroundColor: palette.inputBackground,
      borderRadius: 10,
    },
    deleteBtn: {
      flex: 1,
      padding: 14,
      alignItems: "center",
      backgroundColor: palette.danger,
      borderRadius: 10,
    },
    avatarWrapper: {
      marginRight: 10,
    },
    placeholderCircle: {
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: palette.border,
    },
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
  styles,
}: {
  videoUrl: string;
  styles: ReturnType<typeof createStyles>;
}) => {
  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = false;
  });

  return (
    <View style={styles.videoWrapper}>
      <VideoView
        player={player}
        style={styles.videoPlayer}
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
  const styles = useMemo(() => createStyles(palette), [palette]);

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
        <View style={styles.invalidVideoBanner}>
          <VideoOff size={18} color={palette.danger} />
          <AppText style={styles.invalidVideoText}>
            Video link not valid
          </AppText>
        </View>
      );
    }

    const ytEmbedUrl = getYouTubeEmbedUrl(validUrl);

    if (ytEmbedUrl) {
      return (
        <View style={styles.ytCardBanner}>
          <View style={styles.ytBannerLeft}>
            <VideoIcon size={20} color="#FF0000" />
            <AppText type="bold" style={styles.ytBannerText}>
              YouTube Video Available
            </AppText>
          </View>
          <TouchableOpacity
            style={styles.ytPlayBtn}
            onPress={() => setActiveYouTubeUrl(ytEmbedUrl)}
          >
            <Play size={14} color="#FFFFFF" fill="#FFFFFF" />
            <AppText type="bold" style={styles.ytPlayBtnText}>
              Watch Video
            </AppText>
          </TouchableOpacity>
        </View>
      );
    }

    return <DirectVideoPlayer videoUrl={validUrl} styles={styles} />;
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
      <View style={styles.card}>
        {/* AUTHOR HEADER SECTION */}
        <View style={styles.authorContainer}>
          <View style={{ flexDirection: "row" }}>
            <View style={styles.avatarWrapper}>
              {item.creator?.profilePicture ? (
                <Image
                  source={{ uri: item.creator.profilePicture }}
                  style={styles.authorAvatar}
                  transition={200}
                />
              ) : (
                <View style={[styles.authorAvatar, styles.placeholderCircle]}>
                  <User color={palette.textMuted} size={20} />
                </View>
              )}
            </View>

            <View>
              <AppText type="bold" style={styles.authorName}>
                {item.creator?.firstName} {item.creator?.lastName}
              </AppText>
              <AppText style={styles.datePosted}>
                Posted {new Date(item.createdAt).toLocaleDateString()}
              </AppText>
            </View>
          </View>

          {(item.isOwner || isFamilyOwner) && (
            <View style={styles.actionIcons}>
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
          style={styles.cardHeader}
          activeOpacity={0.7}
          onPress={() => openItem(item, "view")}
        >
          <View style={{ flex: 1 }}>
            <AppText style={styles.labelSmall}>
              {listTypes.length > 1
                ? contentTypeNoun(item?.contentType).toUpperCase()
                : isPatriarch
                  ? "PATRIARCH NAME"
                  : isResolution
                    ? "RESOLUTION"
                    : "ENTRY TITLE"}
            </AppText>
            <View style={styles.titleWithStatus}>
              <AppText type="bold" style={styles.cardTitle}>
                {item?.title || "Untitled"}
              </AppText>
              {isResolution && !!item?.metadata?.resolutionStatus && (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 8,
                    backgroundColor: palette.inputBackground,
                  }}
                >
                  <AppText style={{ fontSize: 11, color: palette.textMuted }}>
                    {item.metadata.resolutionStatus}
                  </AppText>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>

        <View style={styles.descriptionContainer}>
          <AppText
            numberOfLines={isDescExpanded ? undefined : 3}
            style={styles.cardDesc}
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
              <AppText style={styles.readMoreText}>
                {isDescExpanded ? "Show Less" : "Read More..."}
              </AppText>
            </TouchableOpacity>
          )}
        </View>

        {/* MEDIA TOGGLE SWITCH */}
        {hasBothMedia && (
          <View style={styles.toggleContainer}>
            <TouchableOpacity
              style={[
                styles.toggleBtn,
                currentTab === "video" && styles.toggleBtnActive,
              ]}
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
                style={[
                  styles.toggleText,
                  currentTab === "video" && styles.toggleTextActive,
                ]}
              >
                Video
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.toggleBtn,
                currentTab === "picture" && styles.toggleBtnActive,
              ]}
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
                style={[
                  styles.toggleText,
                  currentTab === "picture" && styles.toggleTextActive,
                ]}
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
                style={styles.thumbnail}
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
                  style={styles.thumbnail}
                  contentFit="cover"
                  transition={300}
                />
              </TouchableOpacity>
            )}
          </>
        )}

        <View style={styles.socialSection}>
          <View style={styles.socialBar}>
            <TouchableOpacity
              style={styles.socialBtn}
              onPress={() => handleLike(item._id)}
            >
              <Heart
                size={20}
                color={isLiked ? palette.danger : palette.textMuted}
                fill={isLiked ? palette.danger : "transparent"}
              />
              <AppText
                style={[
                  styles.socialCount,
                  isLiked && { color: palette.danger },
                ]}
              >
                {item?.likes?.length || 0}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.socialBtn}
              onPress={() =>
                setActiveCommentId(
                  activeCommentId === item._id ? null : item._id,
                )
              }
            >
              <MessageCircle size={20} color={palette.textMuted} />
              <AppText style={styles.socialCount}>{comments.length}</AppText>
            </TouchableOpacity>
          </View>

          {comments.length > 0 && (
            <View style={styles.commentContainer}>
              {displayComments.map((comm: any, index: number) => (
                <View key={comm?._id || index} style={styles.commentRow}>
                  <AppText type="bold" style={styles.commentUser}>
                    {comm?.user?.firstName || "Member"}:
                  </AppText>
                  <AppText style={styles.commentText}>{comm?.text}</AppText>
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
                  <AppText style={styles.viewAllText}>
                    {isCommExpanded
                      ? "Show fewer"
                      : `View all ${comments.length} comments`}
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          {activeCommentId === item._id && (
            <View style={styles.commentInputWrapper}>
              <TextInput
                style={styles.commentInput}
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
    <SafeAreaView style={styles.container} edges={["top"]}>
      <StatusBar
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor={palette.surface}
      />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <ChevronLeft size={28} color={palette.text} />
        </TouchableOpacity>
        {!isSearchActive ? (
          <>
            <AppText type="bold" style={styles.headerTitle} numberOfLines={1}>
              {screenTitle}
            </AppText>
            <TouchableOpacity onPress={() => setIsSearchActive(true)}>
              <Search size={24} color={palette.text} />
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.searchWrapper}>
            <TextInput
              style={styles.searchInput}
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
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={palette.primary} />
        </View>
      ) : (
        <KeyboardAvoider>
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={filteredContents}
          renderItem={renderItem}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
          ListHeaderComponent={
            listTypes.length > 1 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                {[null, ...listTypes].map((t) => {
                  const active = typeFilter === t;
                  return (
                    <TouchableOpacity
                      key={t || "all"}
                      onPress={() => setTypeFilter(t)}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: active ? palette.primary : palette.border,
                        backgroundColor: active ? palette.primary : "transparent",
                      }}
                    >
                      <AppText
                        type="bold"
                        style={{ fontSize: 12, color: active ? palette.primaryText : palette.textMuted }}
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
            <View style={styles.centered}>
              <UserCircle2 size={64} color={palette.border} />
              <AppText style={styles.emptyText}>No entries yet</AppText>
            </View>
          }
        />
        </KeyboardAvoider>
      )}
      <TouchableOpacity
        style={styles.fab}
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
        <SafeAreaView style={styles.fullscreenModalContainer}>
          <View style={styles.fullscreenModalHeader}>
            <AppText type="bold" style={styles.fullscreenModalTitle}>
              YouTube Video
            </AppText>
            <TouchableOpacity
              style={styles.fullscreenCloseBtn}
              onPress={() => setActiveYouTubeUrl(null)}
            >
              <X size={24} color={palette.text} />
            </TouchableOpacity>
          </View>
          {activeYouTubeUrl && (
            <WebView
              style={styles.fullscreenWebView}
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
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            style={styles.zoomCloseArea}
            onPress={() => setSelectedZoomImage(null)}
          />
          <Image
            source={{ uri: selectedZoomImage || "" }}
            style={styles.zoomedImage}
            contentFit="contain"
          />
          <TouchableOpacity
            style={styles.zoomCloseButton}
            onPress={() => setSelectedZoomImage(null)}
          >
            <X color="#FFF" size={32} />
          </TouchableOpacity>
        </View>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <AppText type="bold" style={styles.modalTitle}>
              Delete Entry?
            </AppText>
            <AppText style={styles.modalSub}>
              This will be permanently removed.
            </AppText>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText type="bold" style={{ color: palette.text }}>
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.deleteBtn}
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
    </SafeAreaView>
  );
}