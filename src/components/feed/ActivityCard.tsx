import React from "react";
import { View, TouchableOpacity, Image } from "react-native";
import { ChevronRight, Lock, Sparkles } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles, withAlpha } from "@/src/theme/themed";
import { FeedContent, FeedAuthor } from "@/src/redux/slices/feedSlice";
import { activityPresentation } from "@/src/utils/familyModules";

function authorName(author: FeedAuthor | string | null | undefined) {
  if (!author || typeof author === "string") return "A family member";
  return [author.firstName, author.lastName].filter(Boolean).join(" ") || "A family member";
}

function timeLabel(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

export interface ActivityCardProps {
  content: FeedContent;
  currentUserId?: string;
  /** Opens the source page (Donations, Safety Net, Key Dates, ...). */
  onOpen?: (content: FeedContent) => void;
}

/**
 * Family Chat card for a `type: "activity"` item — a pointer to something
 * created in another family module (donation campaign, contribution, safety
 * net, resolution / tradition / history / key date ...). Tapping opens the
 * module page it came from.
 */
export function ActivityCard({ content, currentUserId, onOpen }: ActivityCardProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const meta = content.meta || {};
  const { module, label } = activityPresentation(meta);
  const iconColor = module ? (module.iconColor === "primary" ? colors.primary : module.iconColor) : colors.primary;
  const Icon = module?.Icon || Sparkles;
  const authorId = typeof content.author === "object" ? content.author?._id : content.author;
  const isMine = !!currentUserId && authorId === currentUserId;
  const isRestricted = meta.toSelf === true || (Array.isArray(meta.audience) && meta.audience.length > 0);
  const thumb = content.images?.[0]?.url;

  return (
    <TouchableOpacity
      activeOpacity={onOpen ? 0.85 : 1}
      disabled={!onOpen}
      onPress={() => onOpen?.(content)}
      style={styles.card}
    >
      <View style={[styles.iconBox, { backgroundColor: withAlpha(iconColor, 0.14) }]}>
        <Icon size={20} color={iconColor} />
      </View>

      <View style={styles.body}>
        <View style={styles.topRow}>
          <AppText type="bold" style={[styles.label, { color: iconColor }]} numberOfLines={1}>
            {label}
          </AppText>
          {isRestricted && (
            <View style={styles.privatePill}>
              <Lock size={10} color={colors.textMuted} />
              <AppText style={styles.privateText}>{meta.toSelf ? "Only you" : "Private"}</AppText>
            </View>
          )}
          <AppText style={styles.time}>{timeLabel(content.createdAt)}</AppText>
        </View>

        {!!content.title && (
          <AppText type="bold" style={styles.title} numberOfLines={2}>
            {content.title}
          </AppText>
        )}
        {!!content.body && (
          <AppText style={styles.desc} numberOfLines={3}>
            {content.body}
          </AppText>
        )}

        <View style={styles.footer}>
          <AppText style={styles.by} numberOfLines={1}>
            {isMine ? "You" : authorName(content.author)}
            {module ? ` · ${module.label}` : ""}
          </AppText>
          {onOpen && (
            <View style={styles.openRow}>
              <AppText type="bold" style={styles.openText}>
                Open
              </AppText>
              <ChevronRight size={14} color={colors.primary} />
            </View>
          )}
        </View>
      </View>

      {!!thumb && <Image source={{ uri: thumb }} style={styles.thumb} />}
    </TouchableOpacity>
  );
}

const useStyles = makeThemedStyles((c) => ({
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 12,
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  label: { fontSize: 11.5, letterSpacing: 0.3, textTransform: "uppercase", flexShrink: 1 },
  privatePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: c.surfaceAlt,
  },
  privateText: { fontSize: 10, color: c.textMuted },
  time: { marginLeft: "auto", fontSize: 11, color: c.textMuted },
  title: { fontSize: 15, color: c.text, marginTop: 4 },
  desc: { fontSize: 13.5, color: c.textSecondary, marginTop: 2, lineHeight: 19 },
  footer: { flexDirection: "row", alignItems: "center", marginTop: 8 },
  by: { flex: 1, fontSize: 12, color: c.textMuted },
  openRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  openText: { fontSize: 12.5, color: c.primary },
  thumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: c.surfaceAlt },
}));
