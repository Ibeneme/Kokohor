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
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 16 }}>
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        />
        <View
          style={{
            width: "100%",
            maxWidth: width,
            maxHeight: "100%",
            overflow: "hidden",
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.modalBackground,
          }}
        >
          {children}
        </View>
      </View>
    </Modal>
  );
}
