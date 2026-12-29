import React, { createContext, useContext } from "react";
import { Platform, View } from "react-native";
import { EdgeInsets, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Keeps every screen above the Android navigation bar.
 *
 * Android runs edge-to-edge (always, from Android 15), so the app draws
 * behind the navigation bar / gesture pill. Any screen that didn't pad its
 * own bottom — and many forms, composers and buttons didn't — had inputs
 * sitting under the bar where they can be seen but not tapped.
 *
 * This pads the whole navigation stack by the bar's height once, at the
 * root, and gives the screens a fresh SafeAreaProvider measured from that
 * padded area, so their own bottom insets (tab bar, SafeAreaView,
 * useSafeAreaInsets) become 0 and nothing is padded twice. The status bar
 * at the top stays edge-to-edge as before. iOS is unchanged.
 *
 * Modals are drawn in their own window, which still extends behind the
 * navigation bar: bottom sheets use useSystemBottomInset() for that.
 */
export const SystemInsetsContext = createContext<EdgeInsets | null>(null);

export function NavBarSafeArea({
  children,
  backgroundColor,
}: {
  children: React.ReactNode;
  backgroundColor?: string;
}) {
  const insets = useSafeAreaInsets();
  if (Platform.OS !== "android") {
    return <SystemInsetsContext.Provider value={insets}>{children}</SystemInsetsContext.Provider>;
  }
  return (
    <SystemInsetsContext.Provider value={insets}>
      <View className="flex-1" style={{ paddingBottom: insets.bottom, backgroundColor }}>
        <SafeAreaProvider style={{ flex: 1 }}>{children}</SafeAreaProvider>
      </View>
    </SystemInsetsContext.Provider>
  );
}

/** The device's real insets (navigation bar, status bar), even inside the
 * padded area above. Use for content in a Modal (its own window). */
export function useSystemInsets(): EdgeInsets {
  const ctx = useContext(SystemInsetsContext);
  const local = useSafeAreaInsets();
  return ctx ?? local;
}
