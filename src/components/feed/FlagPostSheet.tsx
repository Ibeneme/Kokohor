import React, { useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Flag, Check } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { TextInput } from "@/src/ui/TextInput";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import {
  FLAG_REASONS,
  FLAG_REASON_LABELS,
  FlagReason,
  flagPost,
} from "@/src/services/moderationApi";

/**
 * "Report this post" sheet.
 *
 * Reporting is deliberately low-friction — pick a reason, optionally add a
 * note, done — and the server treats a second report from the same account
 * as an update rather than a new flag, so a user tapping twice can't inflate
 * the queue.
 */
export function FlagPostSheet({
  visible,
  contentId,
  onClose,
  onFlagged,
}: {
  visible: boolean;
  contentId: string | null;
  onClose: () => void;
  onFlagged?: (flagCount: number) => void;
}) {
  const styles = useStyles();
  const tc = useTheme().colors;
  const insets = useSafeAreaInsets();

  const [reason, setReason] = useState<FlagReason>("spam");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const reset = () => {
    setReason("spam");
    setNotes("");
    setSubmitting(false);
    setDone(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async () => {
    if (!contentId || submitting) return;
    setSubmitting(true);
    try {
      const res = await flagPost(contentId, reason, notes.trim());
      setDone(res.message || "Thanks for reporting.");
      onFlagged?.(res.flagCount);
      // Leave the confirmation up briefly so the report doesn't feel
      // like it vanished into nothing.
      setTimeout(close, 1600);
    } catch (err: any) {
      setDone(
        err?.response?.data?.message || "Couldn't send that report. Try again."
      );
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View className="flex-1 bg-overlay justify-end">
        <TouchableOpacity className="flex-1" activeOpacity={1} onPress={close} />
        <View className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] px-5 pt-2.5" style={{ paddingBottom: insets.bottom + 20 }}>
          <View className="w-10.5 h-1 rounded-[2px] bg-border self-center mb-4" />

          {done ? (
            <View className="items-center py-6.5 gap-3">
              <View className="w-11.5 h-11.5 rounded-[23px] bg-surface items-center justify-center">
                <Check size={22} color={tc.primary} />
              </View>
              <AppText className="text-[14.5px] text-text text-center px-5 leading-[20px]">{done}</AppText>
            </View>
          ) : (
            <>
              <View className="flex-row items-center gap-2">
                <Flag size={18} color={tc.danger} />
                <AppText type="bold" className="text-[18px] text-text">
                  Report this post
                </AppText>
              </View>
              <AppText className="text-[13px] text-text-muted mt-1.5 leading-[19px]">
                Tell us what's wrong. Reports are private — the author isn't
                told who reported them.
              </AppText>

              <View className="flex-row flex-wrap gap-2 mt-4">
                {FLAG_REASONS.map((r) => {
                  const active = reason === r;
                  return (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setReason(r)}
                      className="px-3 py-[9px] rounded-[11px] border border-border"
                      style={[active && {
                          backgroundColor: tc.primary,
                          borderColor: tc.primary,
                        }]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        className={`text-[13px] ${active ? "text-[#1A1A1A]" : "text-text"}`}
                      >
                        {FLAG_REASON_LABELS[r]}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                placeholder="Anything else we should know? (optional)"
                value={notes}
                onChangeText={setNotes}
                multiline
                maxLength={500}
                placeholderTextColor={tc.placeholder}
                className="mt-3.5 min-h-18.5 bg-input-background text-text rounded-[12px] border border-border px-3 pt-2.5 pb-2.5 text-[14px]"
                style={styles.notes}
              />

              <TouchableOpacity
                className={`bg-primary h-12.5 rounded-[14px] items-center justify-center mt-4.5 ${submitting ? "opacity-60" : ""}`}
                onPress={submit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#1A1A1A" />
                ) : (
                  <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
                    Submit report
                  </AppText>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeThemedStyles((c) => ({
  notes: { textAlignVertical: "top" },
}));
