import React from "react";
import { Pressable, TouchableOpacity, View } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { Check, Monitor } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { THEME_OPTIONS, THEMES, ThemeMode } from "@/src/theme/tokens";

export interface ThemePickerModalProps {
  visible: boolean;
  onClose: () => void;
}

/** Bottom-sheet picker: Light / Dark / System, with a swatch preview of each. */
export function ThemePickerModal({ visible, onClose }: ThemePickerModalProps) {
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
      <View className="flex-1 bg-overlay justify-end">
        <Pressable className="flex-1" onPress={onClose} />
        <View className="bg-modal-background rounded-tl-[24px] rounded-tr-[24px] border-t border-border px-5 pt-2.5 pb-8.5">
          <View className="w-9 h-1 rounded-[2px] bg-border self-center mb-4.5" />
          <AppText type="bold" className="text-[19px] text-text">
            Appearance
          </AppText>
          <AppText className="text-[13.5px] text-text-muted mt-1 mb-4">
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
                className={`flex-row items-center gap-3.5 p-3 rounded-[16px] border bg-surface mb-2.5 ${active ? "border-primary" : "border-border"}`}
              >
                {preview ? (
                  <View
                    className="w-11 h-11 rounded-[12px] border overflow-hidden items-center justify-center"
                    style={{
                        backgroundColor: preview.background,
                        borderColor: preview.border,
                      }}
                  >
                    <View
                      className="absolute left-0 right-0 bottom-0 h-4.5"
                      style={{ backgroundColor: preview.surface }}
                    />
                    <View
                      className="absolute top-[7px] left-[7px] w-[11px] h-[11px] rounded-[5.5px]"
                      style={{ backgroundColor: preview.primary }}
                    />
                  </View>
                ) : (
                  <View className="w-11 h-11 rounded-[12px] border overflow-hidden items-center justify-center bg-surface-alt border-border">
                    <Monitor size={18} color={colors.textMuted} />
                  </View>
                )}
                <View className="flex-1">
                  <AppText type="bold" className="text-[15px] text-text">
                    {opt.label}
                  </AppText>
                  <AppText className="text-[12.5px] text-text-muted mt-0.5">{opt.hint}</AppText>
                </View>
                <View className={`w-5.5 h-5.5 rounded-[11px] border-[1.5px] items-center justify-center ${active ? "border-primary" : "border-border"} ${active ? "bg-primary" : ""}`}>
                  {active && <Check size={14} color={colors.primaryText} />}
                </View>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            className="mt-2 py-3.5 rounded-[14px] items-center bg-surface-alt border border-border"
            onPress={onClose}
            activeOpacity={0.8}
          >
            <AppText type="bold" className="text-[15px] text-text">
              Done
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
