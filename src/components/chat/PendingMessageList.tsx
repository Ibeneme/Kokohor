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
    <View className="gap-2 mt-2">
      {items.map((m) => {
        const failed = m.status === "failed";
        const sending = m.status === "sending";

        return (
          <View
            key={m.clientTempId}
            className={`self-end max-w-[82%] rounded-[14px] px-3 py-[9px] opacity-86 bg-card ${failed ? "border-danger" : "border-border"}`}
            style={styles.bubble}
          >
            <AppText className="text-[14.5px] text-text">
              {m.body}
            </AppText>

            <View className="flex-row items-center gap-[5px] mt-[5px] flex-wrap">
              {failed ? (
                <AlertCircle size={12} color={colors.danger} />
              ) : (
                <Clock size={12} color={colors.textMuted} />
              )}

              <AppText
                className={`text-[11px] shrink ${failed ? "text-danger" : "text-text-muted"}`}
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
                <View className="flex-row items-center gap-3 ml-1">
                  <TouchableOpacity
                    onPress={() => onRetry(m.clientTempId)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    className="flex-row items-center gap-1"
                    accessibilityLabel="Retry sending this message"
                  >
                    <RefreshCw size={13} color={colors.primary} />
                    <AppText
                      type="medium"
                      className="text-[11.5px] text-primary"
                    >
                      Retry
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => onDiscard(m.clientTempId)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    className="flex-row items-center gap-1"
                    accessibilityLabel="Discard this message"
                  >
                    <Trash2 size={13} color={colors.textMuted} />
                    <AppText
                      type="medium"
                      className="text-[11.5px] text-text-muted"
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
  bubble: { borderWidth: StyleSheet.hairlineWidth },
});
