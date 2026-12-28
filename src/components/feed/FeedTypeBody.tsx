import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  CheckCircle2,
  Circle,
  Vote,
  HandCoins,
  ClipboardList,
  StickyNote,
  FileBarChart2,
  Clock,
  Pin,
} from "lucide-react-native";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { FeedContent } from "@/src/redux/slices/feedSlice";

export interface FeedTypeBodyProps {
  content: FeedContent;
  currentUserId?: string;
  /** Called when the viewer taps a poll option that isn't closed/voted yet. */
  onVotePoll?: (contentId: string, optionIndex: number) => void;
  /** Detail view shows every option/line in full; the feed card keeps it brief. */
  compact?: boolean;
}

function isPollClosed(endDate: any): boolean {
  if (!endDate) return false;
  return new Date(endDate).getTime() < Date.now();
}

/**
 * Renders the type-specific body of a unified feed item — a poll with
 * tappable/live-updating options, a donation progress bar, a task status +
 * due date strip, a report completion bar, or a note/feature_note card.
 * Falls back to nothing (FeedCard's own title/body text covers the rest:
 * news, suggestion, feature, family_post, message, donation-text, etc.)
 */
export function FeedTypeBody({
  content,
  currentUserId,
  onVotePoll,
  compact = true,
}: FeedTypeBodyProps) {
  const { colors, typeStyle, isDark } = useTheme();
  const meta = content.meta || {};

  if (content.type === "poll") {
    const options: { text: string; votes?: string[] }[] = meta.options || [];
    const totalVotes = options.reduce((sum, o) => sum + (o.votes?.length || 0), 0);
    const closed = isPollClosed(meta.endDate);
    const votedIndex = currentUserId
      ? options.findIndex((o) => (o.votes || []).includes(currentUserId))
      : -1;
    const hasVoted = votedIndex >= 0;

    return (
      <View style={styles.block}>
        <View style={styles.rowIconLabel}>
          <Vote size={14} color={colors.primary} />
          <Text style={[typeStyle.captionMedium, { color: colors.primary, marginLeft: 6 }]}>
            {closed ? "Poll · Ended" : "Poll · Tap to vote"}
          </Text>
        </View>
        {options.map((opt, idx) => {
          const voteCount = opt.votes?.length || 0;
          const pct = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
          const isSelected = votedIndex === idx;
          const showResults = hasVoted || closed;
          const disabled = closed || hasVoted || !onVotePoll;

          return (
            <TouchableOpacity
              key={idx}
              activeOpacity={disabled ? 1 : 0.7}
              disabled={disabled}
              onPress={() => onVotePoll && onVotePoll(content._id, idx)}
              style={[
                styles.pollOption,
                // Light: soft grey pills inside the white post card, no outline.
                isDark
                  ? { backgroundColor: colors.inputBackground, borderColor: colors.border }
                  : { backgroundColor: colors.surfaceAlt, borderColor: "transparent", borderRadius: 16 },
                isSelected && { borderColor: colors.primary, backgroundColor: colors.primary + "1A" },
              ]}
            >
              {showResults && (
                <View
                  style={[
                    styles.pollFill,
                    {
                      width: `${pct}%`,
                      backgroundColor: isSelected ? colors.primary + "33" : colors.border,
                    },
                  ]}
                />
              )}
              <View style={styles.pollOptionRow}>
                <View style={styles.rowIconLabel}>
                  {isSelected ? (
                    <CheckCircle2 size={16} color={colors.primary} />
                  ) : (
                    <Circle size={16} color={colors.textMuted} />
                  )}
                  <Text style={[typeStyle.caption, { color: colors.text, marginLeft: 8 }]}>
                    {opt.text}
                  </Text>
                </View>
                {showResults && (
                  <Text style={[typeStyle.captionMedium, { color: colors.text }]}>{pct}%</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
        <Text style={[typeStyle.caption, { color: colors.textMuted, marginTop: 4 }]}>
          {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
          {closed ? "" : meta.endDate ? ` · ends ${new Date(meta.endDate).toLocaleDateString()}` : ""}
        </Text>
      </View>
    );
  }

  if (content.type === "donation") {
    const target = Number(meta.targetAmount) || 0;
    const raised = Number(meta.totalRaised) || 0;
    const pct = target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0;

    return (
      <View style={[styles.block, styles.donationCard, { backgroundColor: colors.success + "14", borderColor: colors.success + "40" }]}>
        <View style={styles.rowIconLabel}>
          <HandCoins size={15} color={colors.success} />
          <Text style={[typeStyle.captionMedium, { color: colors.success, marginLeft: 6 }]}>
            {meta.purpose || "Family Donation"}
          </Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: colors.border, marginTop: 10 }]}>
          <View
            style={[
              styles.progressFill,
              { width: `${pct}%`, backgroundColor: colors.success },
            ]}
          />
        </View>
        <View style={styles.rowBetween}>
          <Text style={[typeStyle.caption, { color: colors.text }]}>
            {raised.toLocaleString()} raised {target > 0 ? `of ${target.toLocaleString()}` : ""}
          </Text>
          <Text style={[typeStyle.captionMedium, { color: colors.success }]}>{pct}%</Text>
        </View>
        {!compact && meta.minimumDonation ? (
          <Text style={[typeStyle.caption, { color: colors.textMuted, marginTop: 4 }]}>
            Minimum contribution: {meta.minimumDonation}
          </Text>
        ) : null}
        {!compact && meta.deadline ? (
          <Text style={[typeStyle.caption, { color: colors.textMuted, marginTop: 2 }]}>
            Closes {new Date(meta.deadline).toLocaleDateString()}
          </Text>
        ) : null}
      </View>
    );
  }

  if (content.type === "task") {
    const status = meta.status || "Pending";
    return (
      <View style={[styles.block, styles.chipRow]}>
        <View style={[styles.pillChip, { backgroundColor: colors.accent + "1F" }]}>
          <ClipboardList size={13} color={colors.accent} />
          <Text style={[typeStyle.captionMedium, { color: colors.accent, marginLeft: 6 }]}>
            {status}
          </Text>
        </View>
        {meta.deadline ? (
          <View style={[styles.pillChip, { backgroundColor: colors.inputBackground }]}>
            <Clock size={13} color={colors.textMuted} />
            <Text style={[typeStyle.caption, { color: colors.textMuted, marginLeft: 6 }]}>
              Due {new Date(meta.deadline).toLocaleDateString()}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  if (content.type === "report") {
    const status = meta.status || "In Progress";
    const pct = Number(meta.completionPercentage) || 0;
    return (
      <View style={styles.block}>
        <View style={styles.rowBetween}>
          <View style={[styles.pillChip, { backgroundColor: colors.warning + "1F" }]}>
            <FileBarChart2 size={13} color={colors.warning} />
            <Text style={[typeStyle.captionMedium, { color: colors.warning, marginLeft: 6 }]}>
              {status}
            </Text>
          </View>
          <Text style={[typeStyle.captionMedium, { color: colors.text }]}>{pct}%</Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: colors.border, marginTop: 8 }]}>
          <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: colors.warning }]} />
        </View>
      </View>
    );
  }

  if (content.type === "note" || content.type === "feature_note") {
    return (
      <View style={[styles.block, styles.chipRow]}>
        {meta.pinned ? (
          <View style={[styles.pillChip, { backgroundColor: colors.accent + "1F" }]}>
            <Pin size={13} color={colors.accent} />
            <Text style={[typeStyle.captionMedium, { color: colors.accent, marginLeft: 6 }]}>
              Pinned
            </Text>
          </View>
        ) : (
          <View style={[styles.pillChip, { backgroundColor: colors.inputBackground }]}>
            <StickyNote size={13} color={colors.textMuted} />
            <Text style={[typeStyle.caption, { color: colors.textMuted, marginLeft: 6 }]}>Note</Text>
          </View>
        )}
        {!compact && Array.isArray(meta.tags) && meta.tags.length > 0
          ? meta.tags.map((tag: string, i: number) => (
              <View key={i} style={[styles.pillChip, { backgroundColor: colors.inputBackground }]}>
                <Text style={[typeStyle.caption, { color: colors.textMuted }]}>#{tag}</Text>
              </View>
            ))
          : null}
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  block: { marginTop: 10 },
  rowIconLabel: { flexDirection: "row", alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pillChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  pollOption: {
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 6,
    overflow: "hidden",
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  pollFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
  pollOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  donationCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  progressFill: { height: "100%" },
});
