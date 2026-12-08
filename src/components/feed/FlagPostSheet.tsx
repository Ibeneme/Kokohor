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
      <View style={styles.overlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={close} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.handle} />

          {done ? (
            <View style={styles.doneWrap}>
              <View style={styles.doneIcon}>
                <Check size={22} color={tc.primary} />
              </View>
              <AppText style={styles.doneText}>{done}</AppText>
            </View>
          ) : (
            <>
              <View style={styles.headRow}>
                <Flag size={18} color={tc.danger} />
                <AppText type="bold" style={styles.title}>
                  Report this post
                </AppText>
              </View>
              <AppText style={styles.sub}>
                Tell us what's wrong. Reports are private — the author isn't
                told who reported them.
              </AppText>

              <View style={styles.reasons}>
                {FLAG_REASONS.map((r) => {
                  const active = reason === r;
                  return (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setReason(r)}
                      style={[
                        styles.reason,
                        active && {
                          backgroundColor: tc.primary,
                          borderColor: tc.primary,
                        },
                      ]}
                    >
                      <AppText
                        type={active ? "bold" : "regular"}
                        style={[
                          styles.reasonText,
                          active && { color: "#1A1A1A" },
                        ]}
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
                style={styles.notes}
              />

              <TouchableOpacity
                style={[styles.submit, submitting && { opacity: 0.6 }]}
                onPress={submit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#1A1A1A" />
                ) : (
                  <AppText type="bold" style={styles.submitText}>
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
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    alignSelf: "center",
    marginBottom: 16,
  },
  headRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 18, color: c.text },
  sub: { fontSize: 13, color: c.textMuted, marginTop: 6, lineHeight: 19 },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  reason: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: c.border,
  },
  reasonText: { fontSize: 13, color: c.text },
  notes: {
    marginTop: 14,
    minHeight: 74,
    textAlignVertical: "top",
    backgroundColor: c.inputBackground,
    color: c.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14,
  },
  submit: {
    backgroundColor: c.primary,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  submitText: { color: "#1A1A1A", fontSize: 15 },
  doneWrap: { alignItems: "center", paddingVertical: 26, gap: 12 },
  doneIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  doneText: {
    fontSize: 14.5,
    color: c.text,
    textAlign: "center",
    paddingHorizontal: 20,
    lineHeight: 20,
  },
}));
