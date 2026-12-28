import { useEffect, useState } from "react";
import { Keyboard, Platform, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSystemInsets } from "@/src/ui/NavBarSafeArea";

/**
 * Space to leave under a bottom-pinned input (chat composer, comment bar,
 * submit button) so it sits above the Android navigation bar / gesture
 * handle and the iPhone home indicator.
 *
 * Android runs edge-to-edge, so the app draws behind the navigation bar:
 * without this, anything pinned to the bottom of a screen that only pads
 * the top (SafeAreaView edges={["top"]}) is hidden under the system bar.
 *
 * While the keyboard is open it covers the navigation bar anyway, and the
 * KeyboardAvoidingView already lifts the input above the keyboard, so the
 * inset is dropped then (otherwise there'd be an empty gap above the keyboard).
 *
 * `min` keeps a little breathing room on devices with no inset at all.
 */
export function useBottomInset(min = 8): number {
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  if (keyboardOpen) return min;
  return Math.max(insets.bottom, min);
}

/**
 * Bottom space for content inside a Modal / bottom sheet. Modals are their
 * own window and still reach under the Android navigation bar, so this uses
 * the device's real inset (src/ui/NavBarSafeArea.tsx). 0 while typing.
 */
export function useModalBottomInset(min = 0): number {
  const system = useSystemInsets();
  const keyboardOpen = useKeyboardOpen();
  if (keyboardOpen) return min;
  return Math.max(system.bottom, min);
}

function useKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(showEvt, () => setKeyboardOpen(true));
    const s2 = Keyboard.addListener(hideEvt, () => setKeyboardOpen(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  return keyboardOpen;
}

/**
 * For a bottom sheet's container: its own bottom padding plus the safe-area
 * inset, so the last field / button isn't under the Android nav bar (modals
 * are edge-to-edge on Android too).
 *   <View style={[styles.sheet, sheetBottomPadding(styles.sheet, inset)]}>
 */
export function sheetBottomPadding(style: any, inset: number) {
  const flat = StyleSheet.flatten(style) || {};
  const base =
    (typeof flat.paddingBottom === "number" && flat.paddingBottom) ||
    (typeof flat.paddingVertical === "number" && flat.paddingVertical) ||
    (typeof flat.padding === "number" && flat.padding) ||
    0;
  return { paddingBottom: base + inset };
}

/**
 * Android only: the height of the on-screen keyboard (0 when closed).
 *
 * The app runs edge-to-edge, so Android does not resize the window for the
 * keyboard, and KeyboardAvoidingView's "height" mode did not lift chat
 * composers either (it measures its own frame, which a banner or header
 * above it throws off). Padding a bottom-pinned composer by this height
 * puts it right on top of the keyboard. Always 0 on iOS, where
 * KeyboardAvoidingView "padding" works.
 */
export function useAndroidKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const s1 = Keyboard.addListener("keyboardDidShow", (e) =>
      setHeight(Math.max(0, Math.round(e?.endCoordinates?.height || 0)))
    );
    const s2 = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);
  return height;
}
