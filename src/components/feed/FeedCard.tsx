import React, { useEffect, useMemo, useState } from "react";
import { LinkifiedText } from "@/src/components/feed/LinkifiedText";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Share,
  Pressable,
  ActivityIndicator,
  Platform,
} from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useSelector, useDispatch } from "react-redux";
import {
  MessageCircle,
  Repeat2,
  Heart,
  Share as ShareIcon,
  Globe,
  Users as UsersIcon,
  Send,
  MoreHorizontal,
  MoreVertical,
  Pencil,
  Trash2,
  Flag,
  MessageSquare,
  Ban,
  EyeOff,
  X,
} from "lucide-react-native";
import { TextInput } from "@/src/ui/TextInput";
import { AppText } from "@/src/ui/AppText";
import { FlagPostSheet } from "@/src/components/feed/FlagPostSheet";
import { CommentCampaignSheet } from "@/src/components/feed/CommentCampaignSheet";
import { canModerate, adminDeletePost } from "@/src/services/moderationApi";
import { useSingleFlight } from "@/src/utils/useSingleFlight";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { RootState, AppDispatch } from "@/src/redux/store";
import { postShareUrl } from "@/src/redux/services/config";
import { getMyReferralCode, withRef } from "@/src/services/referral";
import {
  FeedContent,
  FeedAuthor,
  ReactionType,
  deleteContent,
  updateContent,
  feedItemDeleted,
} from "@/src/redux/slices/feedSlice";
import { FeedTypeBody } from "@/src/components/feed/FeedTypeBody";
import { ImageViewerModal } from "@/src/components/feed/ImageViewerModal";
import { Modal } from "@/src/ui/AppModal";
import { appAlert } from "@/src/ui/Dialog";
import { VerifiedBadge } from "@/src/components/VerifiedBadge";
import { Avatar } from "@/src/components/Avatar";
import { formatRelative } from "@/src/utils/timeFormat";

// Browsers: the post fills the whole card, with only the name beside the avatar.
const isWeb = Platform.OS === "web";
const MoreIcon = isWeb ? MoreHorizontal : MoreVertical;
// Three photos: one tall on the left, two stacked on the right.
const TRIO = [
  { position: "absolute", left: 0, top: 0, width: "49.2%", height: "100%", aspectRatio: undefined, borderRadius: 12 },
  { position: "absolute", right: 0, top: 0, width: "49.2%", height: "48.7%", aspectRatio: undefined, borderRadius: 12 },
  { position: "absolute", right: 0, bottom: 0, width: "49.2%", height: "48.7%", aspectRatio: undefined, borderRadius: 12 },
] as const;

const EDIT_DELETE_WINDOW_MS = 60 * 60 * 1000;
const COLLAPSED_MAX_LINES = 8;
const COLLAPSED_CHAR_THRESHOLD = 340;

// Matches models/kokohor/UnifiedContent.js's REACTION_TYPES enum exactly.
const REACTION_EMOJI: Record<ReactionType, string> = {
  like: "👍",
  haha: "😂",
  love: "❤️",
  support: "🤗",
  sad: "😢",
  wow: "😮",
};
const REACTION_ORDER: ReactionType[] = [
  "love",
  "like",
  "haha",
  "wow",
  "sad",
  "support",
];

function authorName(author: FeedAuthor | string | null | undefined): string {
  if (!author || typeof author === "string") return "Someone";
  return (
    [author.firstName, author.lastName].filter(Boolean).join(" ") || "Someone"
  );
}

function initials(author: FeedAuthor | string | null | undefined): string {
  if (!author || typeof author === "string") return "?";
  const f = author.firstName?.[0] || "";
  const l = author.lastName?.[0] || "";
  return (f + l).toUpperCase() || "?";
}

// "now", "5m", then the exact time: "14:05", "Yesterday 14:05", "24 Nov, 14:05".
const timeAgo = (iso: string): string => formatRelative(iso);

const compact = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n);

const TYPE_LABEL: Record<string, string> = {
  news: "News",
  task: "Task",
  report: "Report",
  suggestion: "Suggestion",
  poll: "Poll",
  donation: "Donation",
  feature: "Feature",
  note: "Note",
  feature_note: "Note",
  family_post: "Post",
  activity: "Update",
  group_call: "Call",
};

export interface FeedCardProps {
  content: FeedContent;
  currentUserId?: string;
  onReact: (contentId: string, type: ReactionType) => void;
  onAddComment: (
    contentId: string,
    text: string,
    opts?: { parent?: string | null; mentions?: string[] },
  ) => void;
  onRepost: (content: FeedContent) => void;
  /** Lets poll options be voted on directly from the card. */
  onVotePoll?: (contentId: string, optionIndex: number) => void;
  /** Detail view (app/post/[id].tsx): full text, all replies, reply box open. */
  expanded?: boolean;
}

/**
 * X/Twitter-style post row: avatar column, name · family · time, text, media,
 * and a reply / repost / like / share action bar. Tap → post detail; long
 * press the heart for other reactions; share creates a
 * https://kokohorcircle.com/post/<id> link that opens straight in the app.
 */
export function FeedCard({
  content,
  currentUserId,
  onReact,
  onAddComment,
  onRepost,
  onVotePoll,
  expanded = false,
}: FeedCardProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const families = useSelector((s: RootState) => s.family.families);
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [showReply, setShowReply] = useState(expanded);
  const [bodyExpanded, setBodyExpanded] = useState(expanded);
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState<{
    id: string;
    authorName: string;
  } | null>(null);
  const [mentionIds, setMentionIds] = useState<string[]>([]);

  const allMembers = useMemo(() => {
    const seen = new Map<string, { _id: string; name: string }>();
    (families || []).forEach((f: any) =>
      (f.members || []).forEach((m: any) => {
        if (!seen.has(m._id))
          seen.set(m._id, {
            _id: m._id,
            name: `${m.firstName} ${m.lastName}`.trim(),
          });
      }),
    );
    return Array.from(seen.values());
  }, [families]);

  const mentionQuery = useMemo(() => {
    const match = draft.match(/@([^\s@]*)$/);
    return match ? match[1].toLowerCase() : null;
  }, [draft]);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    return allMembers
      .filter((m) => m.name.toLowerCase().includes(mentionQuery))
      .slice(0, 6);
  }, [mentionQuery, allMembers]);

  const pickMention = (m: { _id: string; name: string }) => {
    setDraft((d) => d.replace(/@([^\s@]*)$/, `@${m.name} `));
    setMentionIds((prev) => (prev.includes(m._id) ? prev : [...prev, m._id]));
  };

  const startReply = (commentId: string, authorName: string) => {
    setReplyTarget({ id: commentId, authorName });
    setShowReply(true);
  };
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [flagVisible, setFlagVisible] = useState(false);
  const [campaignVisible, setCampaignVisible] = useState(false);
  // Whether THIS account may moderate, answered by the server. The same
  // check runs again on every moderation request, so this only decides
  // whether the control is drawn.
  const [isModerator, setIsModerator] = useState(false);

  const adminDelete = useSingleFlight(async () => {
    setMenuVisible(false);
    try {
      await adminDeletePost(String(content._id));
      // Drop it locally straight away; the socket event does the same for
      // everyone else who has the post on screen.
      dispatch(
        feedItemDeleted({
          _id: String(content._id),
          family: content.family,
          familyGroupIds: content.familyGroupIds || [],
        })
      );
    } catch (err: any) {
      appAlert(
        "Couldn't remove post",
        err?.response?.data?.message || "Please try again."
      );
    }
  });

  useEffect(() => {
    let alive = true;
    canModerate().then((ok) => {
      if (alive) setIsModerator(ok);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [editVisible, setEditVisible] = useState(false);
  const [editBody, setEditBody] = useState(content.body || "");
  const [deleteSheetVisible, setDeleteSheetVisible] = useState(false);
  // Which delete action is currently in flight ("me" | "everyone" | null) —
  // drives the per-button spinner and keeps both buttons disabled while
  // either request is running, so a second tap can't fire a duplicate call.
  const [deleteBusy, setDeleteBusy] = useState<"me" | "everyone" | null>(null);

  const isOwnPost =
    !!currentUserId &&
    !!content.author &&
    typeof content.author !== "string" &&
    content.author._id === currentUserId;
  const withinEditWindow =
    Date.now() - new Date(content.createdAt).getTime() <= EDIT_DELETE_WINDOW_MS;

  const isLongBody = useMemo(() => {
    const text = (content.body || "").trim();
    if (!text) return false;
    const lineCount = text.split(/\r?\n/).length;
    return (
      text.length > COLLAPSED_CHAR_THRESHOLD || lineCount > COLLAPSED_MAX_LINES
    );
  }, [content.body]);

  const shouldClampBody = !expanded && !bodyExpanded && isLongBody;

  const handleHide = async () => {
    if (deleteBusy) return;
    setDeleteBusy("me");
    try {
      const result = await dispatch(
        deleteContent({ id: content._id, scope: "me" }),
      );
      if (deleteContent.rejected.match(result)) {
        appAlert(
          "Couldn't hide this",
          (result.payload as string) || "Please try again.",
        );
        return;
      }
      setDeleteSheetVisible(false);
    } finally {
      setDeleteBusy(null);
    }
  };

  const handleDeleteForEveryone = async () => {
    if (deleteBusy) return;
    setDeleteBusy("everyone");
    try {
      const result = await dispatch(
        deleteContent({ id: content._id, scope: "everyone" }),
      );
      if (deleteContent.rejected.match(result)) {
        appAlert(
          "Couldn't delete",
          (result.payload as string) || "Please try again.",
        );
        return;
      }
      setDeleteSheetVisible(false);
    } finally {
      setDeleteBusy(null);
    }
  };

  const handleSaveEdit = async () => {
    const text = editBody.trim();
    if (!text) return;
    const result = await dispatch(
      updateContent({ id: content._id, changes: { body: text } }),
    );
    if (updateContent.rejected.match(result)) {
      appAlert(
        "Couldn't save",
        (result.payload as string) || "Please try again.",
      );
      return;
    }
    setEditVisible(false);
  };

  const familyName = useMemo(
    () => families.find((f) => f._id === content.family)?.familyName,
    [families, content.family],
  );

  const myReaction = currentUserId
    ? content.reactions.find((r) => r.user === currentUserId)?.type
    : undefined;
  const totalReactions = content.reactions.length;
  const topReactions = useMemo(() => {
    const counts: Record<string, number> = {};
    content.reactions.forEach(
      (r) => (counts[r.type] = (counts[r.type] || 0) + 1),
    );
    return REACTION_ORDER.filter((t) => counts[t]).slice(0, 3);
  }, [content.reactions]);

  const visibleComments = content.comments.filter((c) => !c.isDeleted);
  const shownComments = expanded ? visibleComments : visibleComments.slice(-2);
  // Normalize every shape the backend (or an older saved item) might hand
  // us for an image: a plain string, { url }, { uri }, or a Mongoose
  // subdoc like { url, publicId, _id }. Anything without a usable http(s)
  // URL after that is dropped rather than handed to <Image> as "".
  const images = ((content.images || []) as any[])
    .map((img) => {
      const raw =
        (typeof img === "string" ? img : img?.url || img?.uri || "") || "";
      // Backblaze/most CDNs serve https; upgrade a bare http link so it
      // isn't silently blocked by ATS/cleartext-traffic policies.
      const url = raw.startsWith("http://")
        ? raw.replace("http://", "https://")
        : raw;
      return { ...(typeof img === "object" && img ? img : {}), url };
    })
    .filter((img) => typeof img.url === "string" && img.url.length > 0);

  const openDetail = () => {
    if (expanded) return;
    router.push({ pathname: "/post/[id]", params: { id: content._id } });
  };

  // Heart = quick "love"; tapping again (or while another reaction is set) removes it.
  const toggleLike = () => {
    onReact(content._id, myReaction || "love");
  };

  const share = async () => {
    // With the sharer's referral code, so a friend who installs from the
    // link counts as their referral.
    const url = withRef(
      postShareUrl(content._id),
      await getMyReferralCode(currentUserId)
    );
    const snippet = (content.title || content.body || "").trim().slice(0, 120);
    try {
      await Share.share({
        message: snippet ? `${snippet}\n\n${url}` : url,
        url,
        title: content.title || "Kokohor",
      });
    } catch {
      /* user dismissed */
    }
  };

  const submitComment = () => {
    const text = draft.trim();
    if (!text) return;
    onAddComment(content._id, text, {
      parent: replyTarget?.id ?? null,
      mentions: mentionIds,
    });
    setDraft("");
    setReplyTarget(null);
    setMentionIds([]);
  };

  const liked = !!myReaction;
  const author = content.author;

  return (
    <Pressable
      onPress={openDetail}
      style={({ pressed }) => [
        styles.row,
        pressed && !expanded && styles.rowPressed,
      ]}
    >
      {/* Repost strip */}
      {content.repostOf && (
        <View className="flex-row items-center gap-1.5 ml-8 mb-1.5">
          <Repeat2 size={13} color={colors.textMuted} />
          <AppText type="bold" className="text-[12.5px] text-text-muted">
            Reposted from {authorName(content.originalAuthor)}
          </AppText>
        </View>
      )}

      <View className="flex-row items-start">
        {/* Left avatar column */}
        <View style={styles.avatar}>
          <Avatar
            profilePicture={
              typeof author !== "string" ? author?.profilePicture : undefined
            }
            avatarConfig={
              typeof author !== "string"
                ? (author as any)?.avatarConfig
                : undefined
            }
            size={42}
          />
        </View>

        <View className="flex-1 min-w-0">
          {/* Line 1: the poster's FULL name (never cut to fit the rest),
              badge and menu. Line 2: type · family · time. */}
          <View className="flex-row items-start min-h-5 pl-0 web:pl-13">
            <View className="flex-1 pr-1.5">
              <AppText type="bold" className="text-[15.5px] text-text leading-[20px]" numberOfLines={2}>
                {authorName(author)}
                {typeof author !== "string" && (
                  <>
                    {" "}
                    <VerifiedBadge user={author as any} size={14} />
                  </>
                )}
              </AppText>
            </View>
            <TouchableOpacity
              onPress={(e: any) => {
                e?.stopPropagation?.();
                setMenuVisible(true);
              }}
              hitSlop={8}
              style={styles.moreBtn}
            >
              <MoreIcon size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.metaRow}>
            {content.type !== "message" && (
              <AppText className="text-[13px] text-primary shrink-[0]" numberOfLines={1}>
                {(content as any).meta?.educative
                  ? `Learning · ${(content as any).meta?.categoryLabel || "Guide"}`
                  : TYPE_LABEL[content.type] || content.type}
                {" · "}
              </AppText>
            )}
            {familyName && content.family ? (
              <TouchableOpacity
                onPress={(e: any) => {
                  e?.stopPropagation?.();
                  router.push({
                    pathname: "/family/[id]",
                    params: { id: String(content.family) },
                  });
                }}
                hitSlop={4}
                className="shrink"
              >
                <AppText
                  className="text-[13.5px] text-text-muted shrink"
                  numberOfLines={1}
                >
                  {familyName}
                </AppText>
              </TouchableOpacity>
            ) : (
              <AppText className="text-[13.5px] text-text-muted shrink" numberOfLines={1}>
                {content.visibility === "public"
                  ? "Public"
                  : content.visibility === "family_group"
                    ? "Family group"
                    : "Family"}
              </AppText>
            )}
            <AppText className="text-[13.5px] text-text-muted shrink-[0]" numberOfLines={1}>
              {` · ${timeAgo(content.createdAt)}`}
            </AppText>
          </View>

          {!!content.title && (
            <AppText type="bold" className="text-[15.5px] text-text mt-[3px] leading-[21px]">
              {content.title}
            </AppText>
          )}
          {!!content.body && (
            <View>
              <LinkifiedText
                style={styles.body}
                numberOfLines={
                  shouldClampBody ? COLLAPSED_MAX_LINES : undefined
                }
              >
                {content.body}
              </LinkifiedText>
              {!expanded && isLongBody && (
                <TouchableOpacity
                  onPress={(e: any) => {
                    e?.stopPropagation?.();
                    setBodyExpanded((prev) => !prev);
                  }}
                  hitSlop={6}
                  className="mt-1 self-start"
                >
                  <AppText type="bold" className="text-[13.5px] text-primary">
                    {bodyExpanded ? "Show less" : "Read more"}
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          )}

          <FeedTypeBody
            content={content}
            currentUserId={currentUserId}
            onVotePoll={onVotePoll}
            compact={!expanded}
          />

          {/* Media grid (1 / 2 / 3+) */}
          {images.length > 0 && (
            <View className={`flex-row flex-wrap mt-2.5 rounded-[16px] overflow-hidden border-border gap-0.5 ${(isWeb && images.length === 3) ? "aspect-[1.6]" : ""}`} style={styles.mediaGrid}>
              {images.slice(0, 4).map((img, idx) => (
                <TouchableOpacity
                  key={`${img.url}-${idx}`}
                  activeOpacity={0.9}
                  onPress={() => setViewerIndex(idx)}
                  className={`bg-surface-alt overflow-hidden ${images.length >= 3 ? "w-[49.6%] aspect-[1.25]" : images.length === 2 ? "w-[49.6%] aspect-[0.85]" : images.length === 1 ? "w-full aspect-[1.6]" : ""}`}
                  style={[isWeb && images.length === 3 && TRIO[idx]]}
                >
                  <Image
                    source={{ uri: img.url }}
                    className="w-full h-full"
                    contentFit="cover"
                    transition={200}
                    cachePolicy="memory-disk"
                    onError={(e: any) =>
                      console.warn(
                        `[FeedCard] image failed to load (post ${content._id}):`,
                        img.url,
                        e?.error || e,
                      )
                    }
                  />
                  {idx === 3 && images.length > 4 && (
                    <View style={styles.moreOverlay}>
                      <AppText type="bold" className="text-on-color text-[20px]">
                        +{images.length - 4}
                      </AppText>
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Reactions summary */}
          {totalReactions > 0 && (
            <AppText className="text-[12.5px] text-text-muted mt-2">
              {topReactions.map((t) => REACTION_EMOJI[t]).join("")}{" "}
              {compact(totalReactions)}
            </AppText>
          )}

          {/* X/Twitter-style action bar: Reply · Repost · Like · Share */}
          <View className="flex-row justify-between items-center mt-2 pr-7 web:pr-0">
            <TouchableOpacity
              className="flex-row items-center gap-[5px] py-1 min-w-11"
              onPress={() => setShowReply((v) => !v)}
              hitSlop={8}
            >
              <MessageCircle size={17} color={colors.textMuted} />
              {visibleComments.length > 0 && (
                <AppText className="text-[12.5px] text-text-muted">
                  {compact(visibleComments.length)}
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center gap-[5px] py-1 min-w-11"
              onPress={() => onRepost(content)}
              hitSlop={8}
            >
              <Repeat2 size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center gap-[5px] py-1 min-w-11"
              onPress={toggleLike}
              onLongPress={() => setShowReactionBar(true)}
              delayLongPress={250}
              hitSlop={8}
            >
              {myReaction && myReaction !== "love" ? (
                <AppText className="text-[15px]">
                  {REACTION_EMOJI[myReaction]}
                </AppText>
              ) : (
                <Heart
                  size={17}
                  color={liked ? colors.danger : colors.textMuted}
                  fill={liked ? colors.danger : "transparent"}
                />
              )}
              {totalReactions > 0 && (
                <AppText
                  className={`text-[12.5px] ${liked ? "text-danger" : "text-text-muted"}`}
                >
                  {compact(totalReactions)}
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              className={`flex-row items-center gap-[5px] py-1 min-w-11 ${isWeb ? "justify-end" : ""}`}
              onPress={share}
              hitSlop={8}
            >
              <ShareIcon size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Reaction picker (long-press the heart) */}
          {showReactionBar && (
            <View className="flex-row self-start gap-0.5 p-1 rounded-[24px] bg-modal-background border border-border mt-1">
              {REACTION_ORDER.map((type) => (
                <TouchableOpacity
                  key={type}
                  className={`p-1.5 rounded-[18px] ${myReaction === type ? "bg-surface-alt" : ""}`}
                  onPress={() => {
                    onReact(content._id, type);
                    setShowReactionBar(false);
                  }}
                >
                  <AppText className="text-[22px]">
                    {REACTION_EMOJI[type]}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Replies thread */}
          {(showReply || expanded) && shownComments.length > 0 && (
            <View className="mt-2 gap-2.5">
              {!expanded && visibleComments.length > shownComments.length && (
                <TouchableOpacity onPress={openDetail}>
                  <AppText className="text-[13px] text-primary mb-0.5">
                    Show all {visibleComments.length} replies
                  </AppText>
                </TouchableOpacity>
              )}
              {shownComments.map((c) => (
                <View key={c._id} className="flex-row gap-2">
                  <View className="w-6.5 h-6.5 rounded-[13px] bg-surface-alt items-center justify-center overflow-hidden">
                    <Avatar
                      profilePicture={
                        typeof c.author !== "string"
                          ? c.author?.profilePicture
                          : undefined
                      }
                      avatarConfig={
                        typeof c.author !== "string"
                          ? (c.author as any)?.avatarConfig
                          : undefined
                      }
                      size={26}
                    />
                  </View>
                  <View className="flex-1">
                    <AppText className="text-[12.5px] text-text-muted">
                      <AppText type="bold" className="text-[13px] text-text">
                        {authorName(c.author)}
                      </AppText>
                      {c.createdAt ? ` · ${timeAgo(c.createdAt)}` : ""}
                    </AppText>
                    <LinkifiedText style={styles.replyText}>{c.text || ""}</LinkifiedText>
                    <TouchableOpacity
                      onPress={() => startReply(c._id, authorName(c.author))}
                      hitSlop={6}
                    >
                      <AppText className="text-[12px] text-text-muted mt-[3px] font-semibold">Reply</AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {(showReply || expanded) && (
            <View>
              {replyTarget && (
                <View className="flex-row items-center justify-between px-0.5 mt-2">
                  <AppText className="text-[12px] text-text-muted">
                    Replying to {replyTarget.authorName}
                  </AppText>
                  <TouchableOpacity
                    onPress={() => setReplyTarget(null)}
                    hitSlop={6}
                  >
                    <AppText className="text-[12px] text-primary font-bold">Cancel</AppText>
                  </TouchableOpacity>
                </View>
              )}
              {mentionSuggestions.length > 0 && (
                <View className="bg-surface-alt rounded-[10px] mt-1.5 py-1">
                  {mentionSuggestions.map((m) => (
                    <TouchableOpacity
                      key={m._id}
                      className="px-3 py-2"
                      onPress={() => pickMention(m)}
                    >
                      <AppText className="text-text">{m.name}</AppText>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <View className="flex-row items-center gap-2 mt-2.5 mb-1.5">
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder="Post your reply — use @ to mention someone"
                  placeholderTextColor={colors.placeholder}
                  className="flex-1 bg-input-background text-text rounded-[18px] px-3.5 py-2 text-[14px] max-h-27.5"
                  onSubmitEditing={submitComment}
                  returnKeyType="send"
                  multiline={expanded}
                />
                <TouchableOpacity
                  onPress={submitComment}
                  disabled={!draft.trim()}
                  className={`w-8.5 h-8.5 rounded-[17px] bg-primary items-center justify-center ${!draft.trim() ? "opacity-40" : ""}`}
                >
                  <Send size={15} color={colors.primaryText} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </View>

      <ImageViewerModal
        visible={viewerIndex !== null}
        images={images}
        initialIndex={viewerIndex || 0}
        onClose={() => setViewerIndex(null)}
      />

      <CommentCampaignSheet
        visible={campaignVisible}
        contentId={String(content._id)}
        onClose={() => setCampaignVisible(false)}
      />

      <FlagPostSheet
        visible={flagVisible}
        contentId={String(content._id)}
        onClose={() => setFlagVisible(false)}
      />

      <Modal visible={menuVisible} transparent animationType="slide">
        <Pressable
          className="flex-1 bg-overlay justify-end"
          onPress={() => setMenuVisible(false)}
        >
          <View className="bg-card rounded-tl-[20px] rounded-tr-[20px] p-4 pb-7">
            <View className="w-10 h-1 rounded-[2px] bg-border self-center mb-3" />
            {isOwnPost && withinEditWindow && (
              <TouchableOpacity
                className="flex-row items-center py-3"
                onPress={() => {
                  setMenuVisible(false);
                  setEditBody(content.body || "");
                  setEditVisible(true);
                }}
              >
                <Pencil size={18} color={colors.text} />
                <AppText
                  className="ml-2.5 text-[15px] text-text"
                >
                  Edit Post
                </AppText>
              </TouchableOpacity>
            )}
            {!isOwnPost && (
              <TouchableOpacity
                className="flex-row items-center py-3"
                onPress={() => {
                  setMenuVisible(false);
                  setFlagVisible(true);
                }}
              >
                <Flag size={18} color={colors.text} />
                <AppText
                  className="ml-2.5 text-[15px] text-text"
                >
                  Report Post
                </AppText>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              className="flex-row items-center py-3"
              onPress={() => {
                setMenuVisible(false);
                setDeleteSheetVisible(true);
              }}
            >
              <Trash2 size={18} color={colors.danger} />
              <AppText
                className="ml-2.5 text-[15px] text-danger"
              >
                Delete / Hide Post
              </AppText>
            </TouchableOpacity>
            {isModerator && (
              <TouchableOpacity
                className="flex-row items-center py-3"
                onPress={() => {
                  setMenuVisible(false);
                  setCampaignVisible(true);
                }}
              >
                <MessageSquare size={18} color={colors.text} />
                <AppText className="ml-2.5 text-[15px] text-text">
                  Add bot comments (admin)
                </AppText>
              </TouchableOpacity>
            )}
            {/* Authorized admins can remove any post outright, whoever
                wrote it. The endpoint re-checks the account list. */}
            {isModerator && (
              <TouchableOpacity
                className="flex-row items-center py-3"
                onPress={adminDelete.run}
                disabled={adminDelete.busy}
              >
                <Ban size={18} color={colors.danger} />
                <AppText
                  className="ml-2.5 text-[15px] text-danger"
                >
                  {adminDelete.busy
                    ? "Removing…"
                    : "Remove from Kokohor (admin)"}
                </AppText>
              </TouchableOpacity>
            )}
          </View>
        </Pressable>
      </Modal>

      {/* Delete bottom sheet — "Delete for me" is always available (any
          time), "Delete for everyone" only within the 1-hour window and
          only for the author. Each button shows its own spinner while its
          request is in flight and both are disabled meanwhile, so a second
          tap can never fire a duplicate delete. */}
      <Modal
        visible={deleteSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => !deleteBusy && setDeleteSheetVisible(false)}
      >
        <Pressable
          className="flex-1 bg-overlay justify-end"
          onPress={() => !deleteBusy && setDeleteSheetVisible(false)}
        >
          <Pressable
            className="bg-card rounded-tl-[20px] rounded-tr-[20px] p-4 pb-7"
            onPress={(e: any) => e.stopPropagation?.()}
          >
            <View className="w-10 h-1 rounded-[2px] bg-border self-center mb-3" />
            <AppText type="bold" className="text-[16px] mb-1">
              Delete this post?
            </AppText>
            <AppText
              className="text-text-muted text-[13px] mb-3.5"
            >
              Choose how you'd like to remove it.
            </AppText>

            {isOwnPost && withinEditWindow && (
              <TouchableOpacity
                className={`flex-row items-center py-3 ${deleteBusy ? "opacity-60" : ""}`}
                onPress={handleDeleteForEveryone}
                disabled={!!deleteBusy}
              >
                {deleteBusy === "everyone" ? (
                  <ActivityIndicator size="small" color={colors.danger} />
                ) : (
                  <Trash2 size={18} color={colors.danger} />
                )}
                <View className="ml-2.5">
                  <AppText
                    className="ml-0 text-[15px] text-danger"
                  >
                    Delete for Everyone
                  </AppText>
                  <AppText className="text-text-muted text-[12px]">
                    Removes it for good — only within 1 hour of posting
                  </AppText>
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              className={`flex-row items-center py-3 ${deleteBusy ? "opacity-60" : ""}`}
              onPress={handleHide}
              disabled={!!deleteBusy}
            >
              {deleteBusy === "me" ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <EyeOff size={18} color={colors.text} />
              )}
              <View className="ml-2.5">
                <AppText
                  className="ml-0 text-[15px] text-text"
                >
                  Delete for Me / Ignore
                </AppText>
                <AppText className="text-text-muted text-[12px]">
                  Hides it from your feed only — anytime, others still see it
                </AppText>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center py-3 justify-center"
              onPress={() => !deleteBusy && setDeleteSheetVisible(false)}
              disabled={!!deleteBusy}
            >
              <AppText
                className="ml-0 text-[15px] text-text-muted"
              >
                Cancel
              </AppText>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={editVisible} transparent animationType="slide">
        <View className="flex-1 bg-overlay justify-end">
          <View className="bg-card rounded-tl-[20px] rounded-tr-[20px] p-4 pb-7">
            <View className="flex-row justify-between items-center mb-3">
              <AppText type="bold" className="text-[16px]">
                Edit Post
              </AppText>
              <TouchableOpacity
                onPress={() => setEditVisible(false)}
                hitSlop={8}
              >
                <X size={20} color={colors.text} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={editBody}
              onChangeText={setEditBody}
              multiline
              className="min-h-25 text-[15px] text-text mb-3.5"
              style={styles.editInput}
              placeholder="What's on your mind?"
              placeholderTextColor={colors.placeholder}
            />
            <TouchableOpacity
              className={`bg-primary rounded-[12px] py-3 items-center ${!editBody.trim() ? "opacity-50" : ""}`}
              disabled={!editBody.trim()}
              onPress={handleSaveEdit}
            >
              <AppText type="bold" className="text-primary-text">
                Save
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </Pressable>
  );
}

const useStyles = makeThemedStyles((c, isDark) => ({
  editInput: { textAlignVertical: "top" },
  // Light: each post is a white, borderless, rounded card floating on the
  // grey canvas. Dark keeps the flat list with hairline dividers.
  row: isDark
    ? {
        margin: isWeb ? 0 : 14,
        paddingHorizontal: isWeb ? 16 : 14,
        paddingTop: 12,
        paddingBottom: 8,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.border,
        backgroundColor: c.background,
      }
    : {
        marginHorizontal: isWeb ? 8 : 12,
        marginVertical: 6,
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 10,
        borderRadius: isWeb ? 14 : 28,
        backgroundColor: c.card,
        ...(isWeb && { borderWidth: 1, borderColor: c.border }),
      },
  rowPressed: { backgroundColor: isDark ? c.surface : c.surfaceAlt },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: isWeb ? 12 : 21,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginRight: 10,
    ...(isWeb && { position: "absolute", top: 0, left: 0 }),
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 1,
    ...(isWeb && { paddingLeft: 52, minHeight: 24 }),
  },
  moreBtn: isWeb
    ? { paddingHorizontal: 9, paddingVertical: 5, marginBottom: -8, borderRadius: 8, borderWidth: 1, borderColor: c.border }
    : { paddingLeft: 6, paddingVertical: 2 },
  body: { fontSize: 15, color: c.text, marginTop: 2, lineHeight: 21 },
  mediaGrid: { borderWidth: isWeb ? 0 : StyleSheet.hairlineWidth },
  moreOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: c.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  replyText: { fontSize: 14, color: c.text, marginTop: 1, lineHeight: 19 },
}));
