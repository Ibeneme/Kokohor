import { fullName } from "@/src/utils/personName";
import React from "react";
import { View, TouchableOpacity } from "react-native";
import { PhoneMissed, PhoneCall, Video, VideoOff, Phone } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { withAlpha } from "@/src/theme/themed";
import { FeedContent, FeedAuthor } from "@/src/redux/slices/feedSlice";
import { formatTimestamp } from "@/src/utils/timeFormat";

export function formatCallDuration(totalSeconds?: number) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const parts: string[] = [];
  if (hrs > 0) parts.push(`${hrs}h`);
  if (mins > 0 || hrs > 0) parts.push(`${mins}m`);
  parts.push(`${secs}s`);
  return parts.join(" ");
}

function firstName(author: FeedAuthor | string | null | undefined) {
  if (!author || typeof author === "string") return "Someone";
  return fullName(author);
}

export interface GroupCallCardProps {
  content: FeedContent;
  currentUserId?: string;
  /** Start a new group call with the same families. */
  onCallBack?: (content: FeedContent) => void;
}

/**
 * Centered timeline entry for a `type: "group_call"` item (posted by the
 * server when a group call ends). Personalized per viewer: someone who was
 * rung but never joined sees it as a missed call.
 */
export function GroupCallCard({ content, currentUserId, onCallBack }: GroupCallCardProps) {
  const { colors } = useTheme();
  const meta = content.meta || {};
  const isVideo = meta.callType === "video";
  const joined: string[] = (meta.joinedIds || []).map(String);
  const invited: string[] = (meta.invitedIds || []).map(String);
  const initiatorId = String(meta.initiatorId || (typeof content.author === "object" ? content.author?._id : content.author) || "");
  const me = currentUserId ? String(currentUserId) : "";
  const isInitiator = !!me && me === initiatorId;

  const nobodyAnswered = meta.status === "missed";
  const missedByMe = !!me && !isInitiator && invited.includes(me) && !joined.includes(me);
  const isMissed = nobodyAnswered || missedByMe;

  const kind = isVideo ? "video" : "voice";
  const title = isMissed
    ? isInitiator
      ? `Group ${kind} call · no answer`
      : `Missed group ${kind} call`
    : `Group ${kind} call`;

  const timeText = formatTimestamp(content.createdAt);

  const detail = isMissed
    ? `${isInitiator ? "You" : firstName(content.author)} called${timeText ? ` · ${timeText}` : ""}`
    : `${joined.length} joined · ${formatCallDuration(meta.duration)}${timeText ? ` · ${timeText}` : ""}`;

  const tint = isMissed ? colors.danger : colors.success;
  const Icon = isMissed ? (isVideo ? VideoOff : PhoneMissed) : isVideo ? Video : PhoneCall;

  return (
    <View className="items-center my-1.5">
      <View className="flex-row items-center gap-2.5 max-w-[92%] bg-surface-alt border border-border rounded-[18px] py-2 pl-2 pr-2.5">
        <View className="w-7.5 h-7.5 rounded-[15px] items-center justify-center" style={{ backgroundColor: withAlpha(tint, 0.15) }}>
          <Icon size={15} color={tint} />
        </View>
        <View className="shrink">
          <AppText type="bold" className={`text-[13.5px] ${isMissed ? "text-danger" : "text-text"}`} numberOfLines={1}>
            {title}
          </AppText>
          <AppText className="text-[11.5px] text-text-muted mt-px" numberOfLines={1}>
            {detail}
          </AppText>
        </View>
        {onCallBack && (
          <TouchableOpacity
            onPress={() => onCallBack(content)}
            className="w-7.5 h-7.5 rounded-[15px] bg-primary items-center justify-center ml-1"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.8}
          >
            {isVideo ? <Video size={15} color={colors.primaryText} /> : <Phone size={15} color={colors.primaryText} />}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
