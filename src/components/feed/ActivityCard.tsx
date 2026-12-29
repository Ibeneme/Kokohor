import React from "react";
import { View, TouchableOpacity, Image } from "react-native";
import { ChevronRight, Lock, Sparkles } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { withAlpha } from "@/src/theme/themed";
import { FeedContent, FeedAuthor } from "@/src/redux/slices/feedSlice";
import { activityPresentation } from "@/src/utils/familyModules";
import { formatTimestamp } from "@/src/utils/timeFormat";

function authorName(author: FeedAuthor | string | null | undefined) {
  if (!author || typeof author === "string") return "A family member";
  return [author.firstName, author.lastName].filter(Boolean).join(" ") || "A family member";
}

const timeLabel = (iso?: string) => formatTimestamp(iso);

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
  const { colors } = useTheme();
  const meta = content.meta || {};
  const { module, label } = activityPresentation(meta);
  const iconColor = module ? (module.iconColor === "primary" ? colors.primary : module.iconColor) : colors.primary;
  const Icon = module?.Icon || Sparkles;
  const authorId = typeof content.author === "object" ? content.author?._id : content.author;
  const isMine = !!currentUserId && authorId === currentUserId;
  const isRestricted = meta.toSelf === true || (Array.isArray(meta.audience) && meta.audience.length > 0);
  const first: any = content.images?.[0];
  const thumb: string | undefined = typeof first === "string" ? first : first?.url;

  return (
    <TouchableOpacity
      activeOpacity={onOpen ? 0.85 : 1}
      disabled={!onOpen}
      onPress={() => onOpen?.(content)}
      className="flex-row items-start bg-card rounded-[16px] border border-border p-3 gap-3"
    >
      <View className="w-10 h-10 rounded-[12px] items-center justify-center" style={{ backgroundColor: withAlpha(iconColor, 0.14) }}>
        <Icon size={20} color={iconColor} />
      </View>

      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <AppText type="bold" className="text-[11.5px] tracking-[0.3px] uppercase shrink" style={{ color: iconColor }} numberOfLines={1}>
            {label}
          </AppText>
          {isRestricted && (
            <View className="flex-row items-center gap-[3px] px-1.5 py-0.5 rounded-[8px] bg-surface-alt">
              <Lock size={10} color={colors.textMuted} />
              <AppText className="text-[10px] text-text-muted">{meta.toSelf ? "Only you" : "Private"}</AppText>
            </View>
          )}
          <AppText className="ml-auto text-[11px] text-text-muted">{timeLabel(content.createdAt)}</AppText>
        </View>

        {!!content.title && (
          <AppText type="bold" className="text-[15px] text-text mt-1" numberOfLines={2}>
            {content.title}
          </AppText>
        )}
        {!!content.body && (
          <AppText className="text-[13.5px] text-text-secondary mt-0.5 leading-[19px]" numberOfLines={3}>
            {content.body}
          </AppText>
        )}

        <View className="flex-row items-center mt-2">
          <AppText className="flex-1 text-[12px] text-text-muted" numberOfLines={1}>
            {isMine ? "You" : authorName(content.author)}
            {module ? ` · ${module.label}` : ""}
          </AppText>
          {onOpen && (
            <View className="flex-row items-center gap-0.5">
              <AppText type="bold" className="text-[12.5px] text-primary">
                Open
              </AppText>
              <ChevronRight size={14} color={colors.primary} />
            </View>
          )}
        </View>
      </View>

      {!!thumb && <Image source={{ uri: thumb }} className="w-14 h-14 rounded-[10px] bg-surface-alt" />}
    </TouchableOpacity>
  );
}
