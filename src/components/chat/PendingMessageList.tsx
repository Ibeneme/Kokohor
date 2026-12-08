import { AlertCircle, Clock, RefreshCw, Trash2 } from "lucide-react-native";
import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

import { useTheme } from "@/src/contexts/ThemeProvider";
import { AppText } from "@/src/ui/AppText";
import type { OutboxMessage } from "@/src/services/outbox";

/**
 * Queued outgoing messages, shown at the bottom of a chat thread.
 *
 * Rendered as the list's footer rather than merged into its data. Queued
 * entries are always the newest thing in the thread — they were composed
 * just now — so the bottom is where they belong, and keeping them out of
 * the FlatList's data means the list's item type, key extractor and
 * renderItem stay untouched. Synthesising fake message objects to slot
 * into `renderItem` would risk crashing on the fields a real message has
 * and a queued one does not (author object, reactions, comments).
 *
 * No safe-area handling here on purpose: this sits inside the list's
 * existing `contentContainerStyle`, so it inherits the thread's padding
 * and cannot introduce a second inset.
 */

export interface PendingMessageListProps {
  items: OutboxMessage[];
  onRetry: (clientTempId: string) => void;
  onDiscard: (clientTempId: string) => void;
  /** True while the device has no connection, for the wording. */
  offline?: boolean;
}

export default function PendingMessageList({
  items,
  onRetry,
  onDiscard,
  offline = false,
}: PendingMessageListProps) {
  const { colors } = useTheme();

  if (!items.length) return null;

  return (
    <View style={styles.wrap}>
      {items.map((m) => {
        const failed = m.status === "failed";
        const sending = m.status === "sending";

        return (
          <View
            key={m.clientTempId}
            style={[
              styles.bubble,
              {
                backgroundColor: colors.card,
                borderColor: failed ? colors.danger : colors.border,
              },
            ]}
          >
            <AppText style={[styles.body, { color: colors.text }]}>
              {m.body}
            </AppText>

            <View style={styles.footer}>
              {failed ? (
                <AlertCircle size={12} color={colors.danger} />
              ) : (
                <Clock size={12} color={colors.textMuted} />
              )}

              <AppText
                style={[
                  styles.status,
                  { color: failed ? colors.danger : colors.textMuted },
                ]}
                numberOfLines={1}
              >
                {failed
                  ? m.lastError || "Didn't send"
                  : sending
                    ? "Sending…"
                    : offline
                      ? "Waiting for connection"
                      : "Queued"}
              </AppText>

              {/* Only a failed message offers actions. A pending one is
                  going to be retried automatically, so a retry button
                  there would invite a tap that changes nothing. */}
              {failed ? (
                <View style={styles.actions}>
                  <TouchableOpacity
                    onPress={() => onRetry(m.clientTempId)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={styles.actionBtn}
                    accessibilityLabel="Retry sending this message"
                  >
                    <RefreshCw size={13} color={colors.primary} />
                    <AppText
                      type="medium"
                      style={[styles.actionText, { color: colors.primary }]}
                    >
                      Retry
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => onDiscard(m.clientTempId)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={styles.actionBtn}
                    accessibilityLabel="Discard this message"
                  >
                    <Trash2 size={13} color={colors.textMuted} />
                    <AppText
                      type="medium"
                      style={[styles.actionText, { color: colors.textMuted }]}
                    >
                      Discard
                    </AppText>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
    marginTop: 8,
  },
  bubble: {
    alignSelf: "flex-end",
    maxWidth: "82%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 9,
    // Queued messages read as provisional rather than delivered.
    opacity: 0.86,
  },
  body: {
    fontSize: 14.5,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 5,
    flexWrap: "wrap",
  },
  status: {
    fontSize: 11,
    flexShrink: 1,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginLeft: 4,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  actionText: {
    fontSize: 11.5,
  },
});
