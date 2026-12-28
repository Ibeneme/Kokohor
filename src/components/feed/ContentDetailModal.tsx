import { LinkifiedText } from "@/src/components/feed/LinkifiedText";
import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { X, MessageCircle } from "lucide-react-native";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { FeedContent, FeedAuthor, ReactionType } from "@/src/redux/slices/feedSlice";
import { FeedTypeBody } from "@/src/components/feed/FeedTypeBody";
import { ImageViewerModal } from "@/src/components/feed/ImageViewerModal";

import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { useModalBottomInset, sheetBottomPadding } from "@/src/hooks/useBottomInset";
function authorName(author: FeedAuthor | string | null | undefined): string {
  if (!author || typeof author === "string") return "Someone";
  return [author.firstName, author.lastName].filter(Boolean).join(" ") || "Someone";
}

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
};

export interface ContentDetailModalProps {
  visible: boolean;
  content: FeedContent | null;
  currentUserId?: string;
  onClose: () => void;
  onAddComment: (contentId: string, text: string) => void;
  onVotePoll?: (contentId: string, optionIndex: number) => void;
}

export function ContentDetailModal({
  visible,
  content,
  currentUserId,
  onClose,
  onAddComment,
  onVotePoll,
}: ContentDetailModalProps) {
  const { colors, typeStyle } = useTheme();
  const [draft, setDraft] = useState("");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const sheetInset = useModalBottomInset();

  if (!content) return null;

  const visibleComments = content.comments.filter((c) => !c.isDeleted);
  const images = content.images || [];

  const submitComment = () => {
    const text = draft.trim();
    if (!text) return;
    onAddComment(content._id, text);
    setDraft("");
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoider>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { borderBottomColor: colors.divider }]}>
          <View style={[styles.typeBadge, { backgroundColor: colors.inputBackground }]}>
            <Text style={[typeStyle.label, { color: colors.textMuted }]}>
              {TYPE_LABEL[content.type] || content.type}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <X size={24} color={colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={[typeStyle.bodyBold, { color: colors.text }]}>
            {authorName(content.author)}
          </Text>
          <Text style={[typeStyle.caption, { color: colors.textMuted, marginTop: 2 }]}>
            {new Date(content.createdAt).toLocaleString()} ·{" "}
            {content.visibility === "public" ? "Public" : "Family"}
          </Text>

          {!!content.title && (
            <Text style={[typeStyle.h2, { color: colors.text, marginTop: 14 }]}>
              {content.title}
            </Text>
          )}
          {!!content.body && (
            <Text style={[typeStyle.body, { color: colors.text, marginTop: 8 }]}>
              {content.body}
            </Text>
          )}

          <FeedTypeBody
            content={content}
            currentUserId={currentUserId}
            onVotePoll={onVotePoll}
            compact={false}
          />

          {images.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 14 }}
            >
              {images.map((img, idx) => (
                <TouchableOpacity key={idx} onPress={() => setViewerIndex(idx)}>
                  <Image
                    source={{ uri: img.url }}
                    style={[
                      styles.thumb,
                      { marginRight: idx === images.length - 1 ? 0 : 8 },
                    ]}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <View style={styles.rowIconLabel}>
            <MessageCircle size={16} color={colors.textMuted} />
            <Text style={[typeStyle.bodyBold, { color: colors.text, marginLeft: 8 }]}>
              Comments ({visibleComments.length})
            </Text>
          </View>

          {visibleComments.length === 0 ? (
            <Text style={[typeStyle.caption, { color: colors.textMuted, marginTop: 8 }]}>
              No comments yet.
            </Text>
          ) : (
            visibleComments.map((c) => (
              <View key={c._id} style={styles.commentRow}>
                <Text style={[typeStyle.captionMedium, { color: colors.text }]}>
                  {authorName(c.author)}{" "}
                </Text>
                <LinkifiedText style={[typeStyle.caption, { color: colors.textMuted, flex: 1 }]}>
                  {c.text || ""}
                </LinkifiedText>
              </View>
            ))
          )}
        </ScrollView>

        <View
          style={[
            styles.commentInputRow,
            { borderTopColor: colors.divider },
            sheetBottomPadding(styles.commentInputRow, sheetInset),
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a comment…"
            placeholderTextColor={colors.placeholder}
            style={[
              styles.commentInput,
              { backgroundColor: colors.inputBackground, color: colors.text },
            ]}
            onSubmitEditing={submitComment}
            returnKeyType="send"
          />
          <TouchableOpacity onPress={submitComment} style={styles.sendBtn}>
            <Text style={[typeStyle.captionMedium, { color: colors.accent }]}>Send</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ImageViewerModal
        visible={viewerIndex !== null}
        images={images}
        initialIndex={viewerIndex || 0}
        onClose={() => setViewerIndex(null)}
      />
      </KeyboardAvoider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 50 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  typeBadge: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scrollContent: { padding: 18, paddingBottom: 40 },
  thumb: {
    width: 140,
    height: 140,
    borderRadius: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
  rowIconLabel: { flexDirection: "row", alignItems: "center" },
  commentRow: {
    flexDirection: "row",
    marginTop: 10,
  },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  commentInput: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
