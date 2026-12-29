import React from "react";
import { Pressable, View } from "react-native";
import { Modal } from "@/src/ui/AppModal";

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
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 justify-center items-center p-4">
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          className="absolute inset-0 bg-overlay"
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
