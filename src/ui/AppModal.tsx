import React from "react";
import { Modal as RNModal, ModalProps, Platform, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { SystemInsetsContext } from "@/src/ui/NavBarSafeArea";

/**
 * Drop-in replacement for React Native's <Modal> (same props).
 *
 * On Android a modal is its own edge-to-edge window, so a bottom sheet's
 * fields and buttons ended up under the navigation bar — visible but not
 * tappable. This measures the modal window's own bottom inset and keeps the
 * content above it. Screens inside get a fresh safe area (bottom = 0), so
 * nothing is padded twice. iOS: plain <Modal>.
 */
export function Modal(props: ModalProps) {
  if (Platform.OS !== "android") return <RNModal {...props} />;
  const { children, ...rest } = props;
  return (
    <RNModal {...rest}>
      {/* Measures this modal window (not the screen behind it). */}
      <SafeAreaProvider style={{ flex: 1 }}>
        <AboveNavBar>{children}</AboveNavBar>
      </SafeAreaProvider>
    </RNModal>
  );
}

function AboveNavBar({ children }: { children?: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <SystemInsetsContext.Provider value={{ ...insets, bottom: 0 }}>
      <View className="flex-1" style={{ paddingBottom: insets.bottom }}>
        <SafeAreaProvider style={{ flex: 1 }}>{children}</SafeAreaProvider>
      </View>
    </SystemInsetsContext.Provider>
  );
}

export default Modal;
