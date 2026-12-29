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
        <View style={styles.repostStrip}>
          <Repeat2 size={13} color={colors.textMuted} />
          <AppText type="bold" style={styles.repostText}>
            Reposted from {authorName(content.originalAuthor)}
          </AppText>
        </View>
      )}

      <View style={styles.main}>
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

        <View style={styles.contentCol}>
          {/* Line 1: the poster's FULL name (never cut to fit the rest),
              badge and menu. Line 2: type · family · time. */}
          <View style={styles.headerRow}>
            <View style={styles.nameWrap}>
              <AppText type="bold" style={styles.name} numberOfLines={2}>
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
              <AppText style={styles.typeTag} numberOfLines={1}>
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
                style={{ flexShrink: 1 }}
              >
                <AppText
                  style={[styles.meta, styles.familyHandle]}
                  numberOfLines={1}
                >
                  {familyName}
                </AppText>
              </TouchableOpacity>
            ) : (
              <AppText style={styles.meta} numberOfLines={1}>
                {content.visibility === "public"
                  ? "Public"
                  : content.visibility === "family_group"
                    ? "Family group"
                    : "Family"}
              </AppText>
            )}
            <AppText style={[styles.meta, { flexShrink: 0 }]} numberOfLines={1}>
              {` · ${timeAgo(content.createdAt)}`}
            </AppText>
          </View>

          {!!content.title && (
            <AppText type="bold" style={styles.title}>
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
                  style={styles.readMoreBtn}
                >
                  <AppText type="bold" style={styles.readMoreText}>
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
            <View style={[styles.mediaGrid, isWeb && images.length === 3 && styles.mediaTrio]}>
              {images.slice(0, 4).map((img, idx) => (
                <TouchableOpacity
                  key={`${img.url}-${idx}`}
                  activeOpacity={0.9}
                  onPress={() => setViewerIndex(idx)}
                  style={[
                    styles.mediaCell,
                    images.length === 1 && styles.mediaSingle,
                    images.length === 2 && styles.mediaHalf,
                    images.length >= 3 && styles.mediaQuarter,
                    isWeb && images.length === 3 && TRIO[idx],
                  ]}
                >
                  <Image
                    source={{ uri: img.url }}
                    style={{ width: "100%", height: "100%" }}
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
                      <AppText type="bold" style={styles.moreText}>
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
            <AppText style={styles.reactionSummary}>
              {topReactions.map((t) => REACTION_EMOJI[t]).join("")}{" "}
              {compact(totalReactions)}
            </AppText>
          )}

          {/* X/Twitter-style action bar: Reply · Repost · Like · Share */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.action}
              onPress={() => setShowReply((v) => !v)}
              hitSlop={8}
            >
              <MessageCircle size={17} color={colors.textMuted} />
              {visibleComments.length > 0 && (
                <AppText style={styles.count}>
                  {compact(visibleComments.length)}
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.action}
              onPress={() => onRepost(content)}
              hitSlop={8}
            >
              <Repeat2 size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.action}
              onPress={toggleLike}
              onLongPress={() => setShowReactionBar(true)}
              delayLongPress={250}
              hitSlop={8}
            >
              {myReaction && myReaction !== "love" ? (
                <AppText style={{ fontSize: 15 }}>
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
                  style={[styles.count, liked && { color: colors.danger }]}
                >
                  {compact(totalReactions)}
                </AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.action, isWeb && { justifyContent: "flex-end" }]}
              onPress={share}
              hitSlop={8}
            >
              <ShareIcon size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Reaction picker (long-press the heart) */}
          {showReactionBar && (
            <View style={styles.reactionBar}>
              {REACTION_ORDER.map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[
                    styles.reactionOption,
                    myReaction === type && {
                      backgroundColor: colors.surfaceAlt,
                    },
                  ]}
                  onPress={() => {
                    onReact(content._id, type);
                    setShowReactionBar(false);
                  }}
                >
                  <AppText style={{ fontSize: 22 }}>
                    {REACTION_EMOJI[type]}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Replies thread */}
          {(showReply || expanded) && shownComments.length > 0 && (
            <View style={styles.thread}>
              {!expanded && visibleComments.length > shownComments.length && (
                <TouchableOpacity onPress={openDetail}>
                  <AppText style={styles.viewAll}>
                    Show all {visibleComments.length} replies
                  </AppText>
                </TouchableOpacity>
              )}
              {shownComments.map((c) => (
                <View key={c._id} style={styles.reply}>
                  <View style={styles.replyAvatar}>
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
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.replyMeta}>
                      <AppText type="bold" style={styles.replyName}>
                        {authorName(c.author)}
                      </AppText>
                      {c.createdAt ? ` · ${timeAgo(c.createdAt)}` : ""}
                    </AppText>
                    <LinkifiedText style={styles.replyText}>{c.text || ""}</LinkifiedText>
                    <TouchableOpacity
                      onPress={() => startReply(c._id, authorName(c.author))}
                      hitSlop={6}
                    >
                      <AppText style={styles.replyToBtn}>Reply</AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {(showReply || expanded) && (
            <View>
              {replyTarget && (
                <View style={styles.replyingToRow}>
                  <AppText style={styles.replyingToText}>
                    Replying to {replyTarget.authorName}
                  </AppText>
                  <TouchableOpacity
                    onPress={() => setReplyTarget(null)}
                    hitSlop={6}
                  >
                    <AppText style={styles.replyingToCancel}>Cancel</AppText>
                  </TouchableOpacity>
                </View>
              )}
              {mentionSuggestions.length > 0 && (
                <View style={styles.mentionDropdown}>
                  {mentionSuggestions.map((m) => (
                    <TouchableOpacity
                      key={m._id}
                      style={styles.mentionRow}
                      onPress={() => pickMention(m)}
                    >
                      <AppText style={{ color: colors.text }}>{m.name}</AppText>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <View style={styles.replyBox}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder="Post your reply — use @ to mention someone"
                  placeholderTextColor={colors.placeholder}
                  style={styles.replyInput}
                  onSubmitEditing={submitComment}
                  returnKeyType="send"
                  multiline={expanded}
                />
                <TouchableOpacity
                  onPress={submitComment}
                  disabled={!draft.trim()}
                  style={[styles.replySend, !draft.trim() && { opacity: 0.4 }]}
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
          style={styles.menuBackdrop}
          onPress={() => setMenuVisible(false)}
        >
          <View style={styles.menuSheet}>
            <View style={styles.menuHandle} />
            {isOwnPost && withinEditWindow && (
              <TouchableOpacity
                style={styles.menuAction}
                onPress={() => {
                  setMenuVisible(false);
                  setEditBody(content.body || "");
                  setEditVisible(true);
                }}
              >
                <Pencil size={18} color={colors.text} />
                <AppText
                  style={[styles.menuActionText, { color: colors.text }]}
                >
                  Edit Post
                </AppText>
              </TouchableOpacity>
            )}
            {!isOwnPost && (
              <TouchableOpacity
                style={styles.menuAction}
                onPress={() => {
                  setMenuVisible(false);
                  setFlagVisible(true);
                }}
              >
                <Flag size={18} color={colors.text} />
                <AppText
                  style={[styles.menuActionText, { color: colors.text }]}
                >
                  Report Post
                </AppText>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.menuAction}
              onPress={() => {
                setMenuVisible(false);
                setDeleteSheetVisible(true);
              }}
            >
              <Trash2 size={18} color={colors.danger} />
              <AppText
                style={[styles.menuActionText, { color: colors.danger }]}
              >
                Delete / Hide Post
              </AppText>
            </TouchableOpacity>
            {isModerator && (
              <TouchableOpacity
                style={styles.menuAction}
                onPress={() => {
                  setMenuVisible(false);
                  setCampaignVisible(true);
                }}
              >
                <MessageSquare size={18} color={colors.text} />
                <AppText style={[styles.menuActionText, { color: colors.text }]}>
                  Add bot comments (admin)
                </AppText>
              </TouchableOpacity>
            )}
            {/* Authorized admins can remove any post outright, whoever
                wrote it. The endpoint re-checks the account list. */}
            {isModerator && (
              <TouchableOpacity
                style={styles.menuAction}
                onPress={adminDelete.run}
                disabled={adminDelete.busy}
              >
                <Ban size={18} color={colors.danger} />
                <AppText
                  style={[styles.menuActionText, { color: colors.danger }]}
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
          style={styles.menuBackdrop}
          onPress={() => !deleteBusy && setDeleteSheetVisible(false)}
        >
          <Pressable
            style={styles.menuSheet}
            onPress={(e: any) => e.stopPropagation?.()}
          >
            <View style={styles.menuHandle} />
            <AppText type="bold" style={{ fontSize: 16, marginBottom: 4 }}>
              Delete this post?
            </AppText>
            <AppText
              style={{
                color: colors.textMuted,
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              Choose how you'd like to remove it.
            </AppText>

            {isOwnPost && withinEditWindow && (
              <TouchableOpacity
                style={[styles.menuAction, deleteBusy && { opacity: 0.6 }]}
                onPress={handleDeleteForEveryone}
                disabled={!!deleteBusy}
              >
                {deleteBusy === "everyone" ? (
                  <ActivityIndicator size="small" color={colors.danger} />
                ) : (
                  <Trash2 size={18} color={colors.danger} />
                )}
                <View style={{ marginLeft: 10 }}>
                  <AppText
                    style={[
                      styles.menuActionText,
                      { color: colors.danger, marginLeft: 0 },
                    ]}
                  >
                    Delete for Everyone
                  </AppText>
                  <AppText style={{ color: colors.textMuted, fontSize: 12 }}>
                    Removes it for good — only within 1 hour of posting
                  </AppText>
                </View>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.menuAction, deleteBusy && { opacity: 0.6 }]}
              onPress={handleHide}
              disabled={!!deleteBusy}
            >
              {deleteBusy === "me" ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <EyeOff size={18} color={colors.text} />
              )}
              <View style={{ marginLeft: 10 }}>
                <AppText
                  style={[
                    styles.menuActionText,
                    { color: colors.text, marginLeft: 0 },
                  ]}
                >
                  Delete for Me / Ignore
                </AppText>
                <AppText style={{ color: colors.textMuted, fontSize: 12 }}>
                  Hides it from your feed only — anytime, others still see it
                </AppText>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.menuAction, { justifyContent: "center" }]}
              onPress={() => !deleteBusy && setDeleteSheetVisible(false)}
              disabled={!!deleteBusy}
            >
              <AppText
                style={[
                  styles.menuActionText,
                  { color: colors.textMuted, marginLeft: 0 },
                ]}
              >
                Cancel
              </AppText>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={editVisible} transparent animationType="slide">
        <View style={styles.menuBackdrop}>
          <View style={styles.menuSheet}>
            <View style={styles.editHeaderRow}>
              <AppText type="bold" style={{ fontSize: 16 }}>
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
              style={styles.editInput}
              placeholder="What's on your mind?"
              placeholderTextColor={colors.placeholder}
            />
            <TouchableOpacity
              style={[styles.editSaveBtn, !editBody.trim() && { opacity: 0.5 }]}
              disabled={!editBody.trim()}
              onPress={handleSaveEdit}
            >
              <AppText type="bold" style={{ color: colors.primaryText }}>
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
  menuBackdrop: {
    flex: 1,
    backgroundColor: c.overlay,
    justifyContent: "flex-end",
  },
  menuSheet: {
    backgroundColor: c.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 28,
  },
  menuHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    alignSelf: "center",
    marginBottom: 12,
  },
  menuAction: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
  menuActionText: { marginLeft: 10, fontSize: 15 },
  editHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  editInput: {
    minHeight: 100,
    textAlignVertical: "top",
    fontSize: 15,
    color: c.text,
    marginBottom: 14,
  },
  editSaveBtn: {
    backgroundColor: c.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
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
  repostStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginLeft: 32,
    marginBottom: 6,
  },
  repostText: { fontSize: 12.5, color: c.textMuted },
  main: { flexDirection: "row", alignItems: "flex-start" },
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
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { fontSize: 14, color: c.text },
  contentCol: { flex: 1, minWidth: 0 },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    minHeight: 20,
    paddingLeft: isWeb ? 52 : 0,
  },
  nameWrap: { flex: 1, paddingRight: 6 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 1,
    ...(isWeb && { paddingLeft: 52, minHeight: 24 }),
  },
  name: { fontSize: 15.5, color: c.text, lineHeight: 20 },
  inlineBadge: { marginLeft: 3, flexShrink: 0 },
  meta: { fontSize: 13.5, color: c.textMuted, flexShrink: 1 },
  familyHandle: { color: c.textMuted },
  moreBtn: isWeb
    ? { paddingHorizontal: 9, paddingVertical: 5, marginBottom: -8, borderRadius: 8, borderWidth: 1, borderColor: c.border }
    : { paddingLeft: 6, paddingVertical: 2 },
  typeTag: { fontSize: 13, color: c.primary, flexShrink: 0 },
  title: { fontSize: 15.5, color: c.text, marginTop: 3, lineHeight: 21 },
  body: { fontSize: 15, color: c.text, marginTop: 2, lineHeight: 21 },
  readMoreBtn: { marginTop: 4, alignSelf: "flex-start" },
  readMoreText: { fontSize: 13.5, color: c.primary },
  mediaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: isWeb ? 0 : StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 2,
  },
  mediaTrio: { aspectRatio: 1.6 },
  mediaCell: { backgroundColor: c.surfaceAlt, overflow: "hidden" },
  mediaSingle: { width: "100%", aspectRatio: 16 / 10 },
  mediaHalf: { width: "49.6%", aspectRatio: 0.85 },
  mediaQuarter: { width: "49.6%", aspectRatio: 1.25 },
  moreOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: c.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { color: c.onColor, fontSize: 20 },
  reactionSummary: { fontSize: 12.5, color: c.textMuted, marginTop: 8 },
  actions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
    paddingRight: isWeb ? 0 : 28,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    minWidth: 44,
  },
  count: { fontSize: 12.5, color: c.textMuted },
  reactionBar: {
    flexDirection: "row",
    alignSelf: "flex-start",
    gap: 2,
    padding: 4,
    borderRadius: 24,
    backgroundColor: c.modalBackground,
    borderWidth: 1,
    borderColor: c.border,
    marginTop: 4,
  },
  reactionOption: { padding: 6, borderRadius: 18 },
  thread: { marginTop: 8, gap: 10 },
  viewAll: { fontSize: 13, color: c.primary, marginBottom: 2 },
  reply: { flexDirection: "row", gap: 8 },
  replyAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  replyMeta: { fontSize: 12.5, color: c.textMuted },
  replyName: { fontSize: 13, color: c.text },
  replyText: { fontSize: 14, color: c.text, marginTop: 1, lineHeight: 19 },
  replyToBtn: {
    fontSize: 12,
    color: c.textMuted,
    marginTop: 3,
    fontWeight: "600",
  },
  replyingToRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
    marginTop: 8,
  },
  replyingToText: { fontSize: 12, color: c.textMuted },
  replyingToCancel: { fontSize: 12, color: c.primary, fontWeight: "700" },
  mentionDropdown: {
    backgroundColor: c.surfaceAlt,
    borderRadius: 10,
    marginTop: 6,
    paddingVertical: 4,
  },
  mentionRow: { paddingHorizontal: 12, paddingVertical: 8 },
  replyBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    marginBottom: 6,
  },
  replyInput: {
    flex: 1,
    backgroundColor: c.inputBackground,
    color: c.text,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14,
    maxHeight: 110,
  },
  replySend: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
}));
