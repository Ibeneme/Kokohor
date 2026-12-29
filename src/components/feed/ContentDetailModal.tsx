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
      <View className="flex-1 pt-12.5 bg-background">
        <View className="flex-row items-center justify-between px-4.5 pb-3.5 border-b-divider" style={styles.header}>
          <View className="rounded-[8px] px-2.5 py-[5px] bg-input-background">
            <Text style={[typeStyle.label, { color: colors.textMuted }]}>
              {TYPE_LABEL[content.type] || content.type}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <X size={24} color={colors.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerClassName="p-4.5 pb-10">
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
              className="mt-3.5"
            >
              {images.map((img, idx) => (
                <TouchableOpacity key={idx} onPress={() => setViewerIndex(idx)}>
                  <Image
                    source={{ uri: img.url }}
                    className={`w-35 h-35 rounded-[12px] ${idx === images.length - 1 ? "mr-0" : "mr-2"}`}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          <View className="my-4 bg-divider" style={styles.divider} />

          <View className="flex-row items-center">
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
              <View key={c._id} className="flex-row mt-2.5">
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
          className="flex-row items-center p-3.5 border-t-divider"
          style={[styles.commentInputRow, sheetBottomPadding(styles.commentInputRow, sheetInset)]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a comment…"
            placeholderTextColor={colors.placeholder}
            className="flex-1 rounded-[10px] px-3 py-2.5 text-[14px] bg-input-background text-text"
            onSubmitEditing={submitComment}
            returnKeyType="send"
          />
          <TouchableOpacity onPress={submitComment} className="px-3 py-2.5">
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
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  divider: { height: StyleSheet.hairlineWidth },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
