import React from "react";
import { Pressable, TouchableOpacity, View } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { Check, Monitor } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { THEME_OPTIONS, THEMES, ThemeMode } from "@/src/theme/tokens";

export interface ThemePickerModalProps {
  visible: boolean;
  onClose: () => void;
}

/** Bottom-sheet picker: Light / Dark / System, with a swatch preview of each. */
export function ThemePickerModal({ visible, onClose }: ThemePickerModalProps) {
  const styles = useStyles();
  const { mode, setMode, colors } = useTheme();

  const choose = (next: ThemeMode) => {
    setMode(next);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <AppText type="bold" style={styles.title}>
            Appearance
          </AppText>
          <AppText style={styles.subtitle}>
            Choose how Kokohor looks on this device.
          </AppText>

          {THEME_OPTIONS.map((opt) => {
            const active = mode === opt.mode;
            const preview = opt.mode === "system" ? null : THEMES[opt.mode];
            return (
              <TouchableOpacity
                key={opt.mode}
                activeOpacity={0.8}
                onPress={() => choose(opt.mode)}
                style={[styles.row, active && styles.rowActive]}
              >
                {preview ? (
                  <View
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: preview.background,
                        borderColor: preview.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.swatchInner,
                        { backgroundColor: preview.surface },
                      ]}
                    />
                    <View
                      style={[
                        styles.swatchDot,
                        { backgroundColor: preview.primary },
                      ]}
                    />
                  </View>
                ) : (
                  <View style={[styles.swatch, styles.systemSwatch]}>
                    <Monitor size={18} color={colors.textMuted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <AppText type="bold" style={styles.label}>
                    {opt.label}
                  </AppText>
                  <AppText style={styles.hint}>{opt.hint}</AppText>
                </View>
                <View style={[styles.radio, active && styles.radioActive]}>
                  {active && <Check size={14} color={colors.primaryText} />}
                </View>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <AppText type="bold" style={styles.closeText}>
              Done
            </AppText>
          </TouchableOpacity>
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
    borderTopWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    alignSelf: "center",
    marginBottom: 18,
  },
  title: { fontSize: 19, color: c.text },
  subtitle: {
    fontSize: 13.5,
    color: c.textMuted,
    marginTop: 4,
    marginBottom: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    marginBottom: 10,
  },
  rowActive: { borderColor: c.primary },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  swatchInner: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 18,
  },
  swatchDot: {
    position: "absolute",
    top: 7,
    left: 7,
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
  systemSwatch: { backgroundColor: c.surfaceAlt, borderColor: c.border },
  label: { fontSize: 15, color: c.text },
  hint: { fontSize: 12.5, color: c.textMuted, marginTop: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: { backgroundColor: c.primary, borderColor: c.primary },
  closeBtn: {
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
  },
  closeText: { fontSize: 15, color: c.text },
}));
