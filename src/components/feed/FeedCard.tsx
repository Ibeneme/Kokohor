import React, { useMemo, useState } from "react";
import { View, Image, TouchableOpacity, StyleSheet, Share, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { useSelector } from "react-redux";
import {
  MessageCircle,
  Repeat2,
  Heart,
  Share as ShareIcon,
  Globe,
  Users as UsersIcon,
  Send,
} from "lucide-react-native";
import { TextInput } from "@/src/ui/TextInput";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { RootState } from "@/src/redux/store";
import { postShareUrl } from "@/src/redux/services/config";
import { FeedContent, FeedAuthor, ReactionType } from "@/src/redux/slices/feedSlice";
import { FeedTypeBody } from "@/src/components/feed/FeedTypeBody";
import { ImageViewerModal } from "@/src/components/feed/ImageViewerModal";

// Matches models/kokohor/UnifiedContent.js's REACTION_TYPES enum exactly.
const REACTION_EMOJI: Record<ReactionType, string> = {
  like: "👍",
  haha: "😂",
  love: "❤️",
  support: "🤗",
  sad: "😢",
  wow: "😮",
};
const REACTION_ORDER: ReactionType[] = ["love", "like", "haha", "wow", "sad", "support"];

function authorName(author: FeedAuthor | string | null | undefined): string {
  if (!author || typeof author === "string") return "Someone";
  return [author.firstName, author.lastName].filter(Boolean).join(" ") || "Someone";
}

function initials(author: FeedAuthor | string | null | undefined): string {
  if (!author || typeof author === "string") return "?";
  const f = author.firstName?.[0] || "";
  const l = author.lastName?.[0] || "";
  return (f + l).toUpperCase() || "?";
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n));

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
  onAddComment: (contentId: string, text: string) => void;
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
 * https://kokokorcircle.com/post/<id> link that opens straight in the app.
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
  const families = useSelector((s: RootState) => s.family.families);
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [showReply, setShowReply] = useState(expanded);
  const [draft, setDraft] = useState("");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const familyName = useMemo(
    () => families.find((f) => f._id === content.family)?.familyName,
    [families, content.family]
  );

  const myReaction = currentUserId
    ? content.reactions.find((r) => r.user === currentUserId)?.type
    : undefined;
  const totalReactions = content.reactions.length;
  const topReactions = useMemo(() => {
    const counts: Record<string, number> = {};
    content.reactions.forEach((r) => (counts[r.type] = (counts[r.type] || 0) + 1));
    return REACTION_ORDER.filter((t) => counts[t]).slice(0, 3);
  }, [content.reactions]);

  const visibleComments = content.comments.filter((c) => !c.isDeleted);
  const shownComments = expanded ? visibleComments : visibleComments.slice(-2);
  const images = content.images || [];

  const openDetail = () => {
    if (expanded) return;
    router.push({ pathname: "/post/[id]", params: { id: content._id } });
  };

  // Heart = quick "love"; tapping again (or while another reaction is set) removes it.
  const toggleLike = () => {
    onReact(content._id, myReaction || "love");
  };

  const share = async () => {
    const url = postShareUrl(content._id);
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
    onAddComment(content._id, text);
    setDraft("");
  };

  const liked = !!myReaction;
  const author = content.author;

  return (
    <Pressable onPress={openDetail} style={({ pressed }) => [styles.row, pressed && !expanded && styles.rowPressed]}>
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
        {/* Avatar column */}
        <View style={styles.avatar}>
          {typeof author !== "string" && author?.profilePicture ? (
            <Image source={{ uri: author.profilePicture }} style={styles.avatarImg} />
          ) : (
            <AppText type="bold" style={styles.avatarText}>
              {initials(author)}
            </AppText>
          )}
        </View>

        <View style={styles.contentCol}>
          {/* Name · family · time */}
          <View style={styles.headerRow}>
            <AppText type="bold" style={styles.name} numberOfLines={1}>
              {authorName(author)}
            </AppText>
            <AppText style={styles.meta} numberOfLines={1}>
              {content.visibility === "public" ? " · Public" : familyName ? ` · ${familyName}` : " · Family"}
              {` · ${timeAgo(content.createdAt)}`}
            </AppText>
            <View style={{ flex: 1 }} />
            {content.visibility === "public" ? (
              <Globe size={13} color={colors.textMuted} />
            ) : (
              <UsersIcon size={13} color={colors.textMuted} />
            )}
          </View>
          {content.type !== "message" && (
            <AppText style={styles.typeTag}>{TYPE_LABEL[content.type] || content.type}</AppText>
          )}

          {!!content.title && (
            <AppText type="bold" style={styles.title}>
              {content.title}
            </AppText>
          )}
          {!!content.body && (
            <AppText style={styles.body} numberOfLines={expanded ? undefined : 8}>
              {content.body}
            </AppText>
          )}

          <FeedTypeBody content={content} currentUserId={currentUserId} onVotePoll={onVotePoll} compact={!expanded} />

          {/* Media grid (1 / 2 / 3+) */}
          {images.length > 0 && (
            <View style={styles.mediaGrid}>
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
                  ]}
                >
                  <Image source={{ uri: img.url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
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
              {topReactions.map((t) => REACTION_EMOJI[t]).join("")} {compact(totalReactions)}
            </AppText>
          )}

          {/* Action bar */}
          <View style={styles.actions}>
            <TouchableOpacity style={styles.action} onPress={() => setShowReply((v) => !v)} hitSlop={8}>
              <MessageCircle size={18} color={colors.textMuted} />
              {visibleComments.length > 0 && <AppText style={styles.count}>{compact(visibleComments.length)}</AppText>}
            </TouchableOpacity>

            <TouchableOpacity style={styles.action} onPress={() => onRepost(content)} hitSlop={8}>
              <Repeat2 size={19} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.action}
              onPress={toggleLike}
              onLongPress={() => setShowReactionBar(true)}
              delayLongPress={250}
              hitSlop={8}
            >
              {myReaction && myReaction !== "love" ? (
                <AppText style={{ fontSize: 16 }}>{REACTION_EMOJI[myReaction]}</AppText>
              ) : (
                <Heart size={18} color={liked ? colors.danger : colors.textMuted} fill={liked ? colors.danger : "transparent"} />
              )}
              {totalReactions > 0 && (
                <AppText style={[styles.count, liked && { color: colors.danger }]}>{compact(totalReactions)}</AppText>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.action} onPress={share} hitSlop={8}>
              <ShareIcon size={17} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Reaction picker (long-press the heart) */}
          {showReactionBar && (
            <View style={styles.reactionBar}>
              {REACTION_ORDER.map((type) => (
                <TouchableOpacity
                  key={type}
                  style={[styles.reactionOption, myReaction === type && { backgroundColor: colors.surfaceAlt }]}
                  onPress={() => {
                    onReact(content._id, type);
                    setShowReactionBar(false);
                  }}
                >
                  <AppText style={{ fontSize: 22 }}>{REACTION_EMOJI[type]}</AppText>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Replies thread */}
          {(showReply || expanded) && shownComments.length > 0 && (
            <View style={styles.thread}>
              {!expanded && visibleComments.length > shownComments.length && (
                <TouchableOpacity onPress={openDetail}>
                  <AppText style={styles.viewAll}>Show all {visibleComments.length} replies</AppText>
                </TouchableOpacity>
              )}
              {shownComments.map((c) => (
                <View key={c._id} style={styles.reply}>
                  <View style={styles.replyAvatar}>
                    {typeof c.author !== "string" && c.author?.profilePicture ? (
                      <Image source={{ uri: c.author.profilePicture }} style={styles.avatarImg} />
                    ) : (
                      <AppText type="bold" style={{ fontSize: 10, color: colors.text }}>
                        {initials(c.author)}
                      </AppText>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.replyMeta}>
                      <AppText type="bold" style={styles.replyName}>
                        {authorName(c.author)}
                      </AppText>
                      {c.createdAt ? ` · ${timeAgo(c.createdAt)}` : ""}
                    </AppText>
                    <AppText style={styles.replyText}>{c.text}</AppText>
                  </View>
                </View>
              ))}
            </View>
          )}

          {(showReply || expanded) && (
            <View style={styles.replyBox}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Post your reply"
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
          )}
        </View>
      </View>

      <ImageViewerModal
        visible={viewerIndex !== null}
        images={images}
        initialIndex={viewerIndex || 0}
        onClose={() => setViewerIndex(null)}
      />
    </Pressable>
  );
}

const useStyles = makeThemedStyles((c) => ({
  row: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
    backgroundColor: c.background,
  },
  rowPressed: { backgroundColor: c.surface },
  repostStrip: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: 30, marginBottom: 4 },
  repostText: { fontSize: 12.5, color: c.textMuted },
  main: { flexDirection: "row" },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginRight: 10,
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { fontSize: 14, color: c.text },
  contentCol: { flex: 1, minWidth: 0 },
  headerRow: { flexDirection: "row", alignItems: "center" },
  name: { fontSize: 15, color: c.text, flexShrink: 1, maxWidth: "55%" },
  meta: { fontSize: 14, color: c.textMuted, flexShrink: 1 },
  typeTag: { fontSize: 12, color: c.primary, marginTop: 1 },
  title: { fontSize: 15.5, color: c.text, marginTop: 4, lineHeight: 21 },
  body: { fontSize: 15, color: c.text, marginTop: 2, lineHeight: 21 },
  mediaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 10,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 2,
  },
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
    paddingRight: 24,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, minWidth: 44 },
  count: { fontSize: 13, color: c.textMuted },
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
  thread: { marginTop: 6, gap: 10 },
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
