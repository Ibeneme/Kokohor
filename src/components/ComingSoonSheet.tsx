import React from "react";
import { View, TouchableOpacity, ScrollView } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  X,
  ShieldCheck,
  MessageSquare,
  Clock,
  Eye,
  Sparkles,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";

export interface ComingSoonPoint {
  icon: React.ReactNode;
  title: string;
  body: string;
}

/**
 * Generic "Coming Soon" bottom sheet used to introduce a feature that is
 * announced but not switched on yet.
 */
export function ComingSoonSheet({
  visible,
  onClose,
  eyebrow,
  title,
  intro,
  points,
  footnote,
}: {
  visible: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  intro: string;
  points?: ComingSoonPoint[];
  footnote?: string;
}) {
  const styles = useStyles();
  const tc = useTheme().colors;
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 22 }]}>
          <View style={styles.handle} />

          <View style={styles.headRow}>
            <View style={styles.badge}>
              <Sparkles size={13} color="#1A1A1A" />
              <AppText type="bold" style={styles.badgeText}>
                {eyebrow || "COMING SOON"}
              </AppText>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <X size={20} color={tc.text} />
            </TouchableOpacity>
          </View>

          <AppText type="bold" style={styles.title}>
            {title}
          </AppText>
          <AppText style={styles.intro}>{intro}</AppText>

          {!!points?.length && (
            <ScrollView
              style={{ maxHeight: 320 }}
              contentContainerStyle={{ paddingTop: 6 }}
              showsVerticalScrollIndicator={false}
            >
              {points.map((p) => (
                <View key={p.title} style={styles.point}>
                  <View style={styles.pointIcon}>{p.icon}</View>
                  <View style={{ flex: 1 }}>
                    <AppText type="bold" style={styles.pointTitle}>
                      {p.title}
                    </AppText>
                    <AppText style={styles.pointBody}>{p.body}</AppText>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}

          {!!footnote && <AppText style={styles.footnote}>{footnote}</AppText>}

          <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
            <AppText type="bold" style={styles.primaryBtnText}>
              Got it
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/** The Parental Controls overview, ready to drop in anywhere. */
export function ParentalControlsComingSoon({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const tc = useTheme().colors;
  return (
    <ComingSoonSheet
      visible={visible}
      onClose={onClose}
      title="Parental Controls"
      intro="A guided way for parents and guardians to keep younger family members safe on Kokohor — protection that fits their age, and loosens as they grow up."
      points={[
        {
          icon: <ShieldCheck size={17} color={tc.primary} />,
          title: "Guided protection by age",
          body: "Add a child with their age, and Kokohor sets sensible safety limits for them from the start.",
        },
        {
          icon: <MessageSquare size={17} color={tc.primary} />,
          title: "Communication boundaries",
          body: "Keep messages and calls to your family circle and trusted contacts, so strangers can't reach them.",
        },
        {
          icon: <Clock size={17} color={tc.primary} />,
          title: "Healthy screen habits",
          body: "Quiet hours and daily time limits to keep Kokohor out of homework and bedtime.",
        },
        {
          icon: <Eye size={17} color={tc.primary} />,
          title: "Oversight, not surveillance",
          body: "Check in on activity and look at their account in read-only mode — you can never post or message as them."
        },
      ]}
      footnote="When they turn 18, their account becomes fully their own and every limit is lifted automatically."
    />
  );
}

const useStyles = makeThemedStyles((c) => ({
  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.modalBackground,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 22,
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
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: c.primary,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
  },
  badgeText: { fontSize: 10, color: "#1A1A1A", letterSpacing: 1 },
  title: { fontSize: 21, color: c.text, marginBottom: 6 },
  intro: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
  point: { flexDirection: "row", gap: 12, marginTop: 16 },
  pointIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  pointTitle: { fontSize: 14.5, color: c.text },
  pointBody: { fontSize: 12.8, color: c.textMuted, marginTop: 2, lineHeight: 18 },
  footnote: {
    fontSize: 12.5,
    color: c.textMuted,
    lineHeight: 18,
    marginTop: 18,
    fontStyle: "italic",
  },
  primaryBtn: {
    backgroundColor: c.primary,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
  },
  primaryBtnText: { color: "#1A1A1A", fontSize: 15 },
}));
