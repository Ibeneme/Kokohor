import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useTheme } from "@/src/contexts/ThemeProvider";

/** A small centred card over a dimmed screen; tapping outside closes it. */
export function PopupCard({
  visible = true,
  onClose,
  width,
  children,
}: {
  visible?: boolean;
  onClose: () => void;
  width: number;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 justify-center items-center p-4">
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        />
        <View
          className="w-full max-h-full overflow-hidden rounded-[20px] border border-border bg-modal-background"
          style={{ maxWidth: width }}
        >
          {children}
        </View>
      </View>
    </Modal>
  );
}
