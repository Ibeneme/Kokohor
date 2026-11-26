import React from "react";
import { View, TouchableOpacity } from "react-native";
import { PhoneMissed, PhoneCall, Video, VideoOff, Phone } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles, withAlpha } from "@/src/theme/themed";
import { FeedContent, FeedAuthor } from "@/src/redux/slices/feedSlice";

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
  return author.firstName || "Someone";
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
  const styles = useStyles();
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

  const time = new Date(content.createdAt);
  const timeText = isNaN(time.getTime())
    ? ""
    : time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const detail = isMissed
    ? `${isInitiator ? "You" : firstName(content.author)} called${timeText ? ` · ${timeText}` : ""}`
    : `${joined.length} joined · ${formatCallDuration(meta.duration)}${timeText ? ` · ${timeText}` : ""}`;

  const tint = isMissed ? colors.danger : colors.success;
  const Icon = isMissed ? (isVideo ? VideoOff : PhoneMissed) : isVideo ? Video : PhoneCall;

  return (
    <View style={styles.row}>
      <View style={styles.pill}>
        <View style={[styles.iconBox, { backgroundColor: withAlpha(tint, 0.15) }]}>
          <Icon size={15} color={tint} />
        </View>
        <View style={{ flexShrink: 1 }}>
          <AppText type="bold" style={[styles.title, isMissed && { color: colors.danger }]} numberOfLines={1}>
            {title}
          </AppText>
          <AppText style={styles.detail} numberOfLines={1}>
            {detail}
          </AppText>
        </View>
        {onCallBack && (
          <TouchableOpacity
            onPress={() => onCallBack(content)}
            style={styles.callBack}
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

const useStyles = makeThemedStyles((c) => ({
  row: { alignItems: "center", marginVertical: 6 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    maxWidth: "92%",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 18,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 10,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 13.5, color: c.text },
  detail: { fontSize: 11.5, color: c.textMuted, marginTop: 1 },
  callBack: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
}));
